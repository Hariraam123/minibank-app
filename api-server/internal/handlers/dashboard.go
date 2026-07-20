package handlers

import (
	"database/sql"
	"net/http"
	"strconv"
	"time"

	"minibank/internal/models"
)

func (h *Handlers) GetDashboardSummary(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var s models.DashboardSummary

	h.db.QueryRowContext(ctx, `SELECT CAST(COUNT(*) AS INT) FROM users`).Scan(&s.TotalCustomers)
	h.db.QueryRowContext(ctx, `SELECT CAST(COUNT(*) AS INT) FROM accounts`).Scan(&s.TotalAccounts)
	h.db.QueryRowContext(ctx,
		`SELECT
			COALESCE(SUM(CASE WHEN account_type='checking' THEN CAST(balance AS FLOAT) ELSE 0 END),0),
			COALESCE(SUM(CASE WHEN account_type='savings' THEN CAST(balance AS FLOAT) ELSE 0 END),0),
			COALESCE(SUM(CAST(balance AS FLOAT)),0)
		 FROM accounts`,
	).Scan(&s.CheckingBalance, &s.SavingsBalance, &s.TotalBalance)

	todayStart := time.Now().Truncate(24 * time.Hour)
	h.db.QueryRowContext(ctx,
		`SELECT
			COALESCE(SUM(CASE WHEN type IN ('deposit','transfer_in') THEN CAST(amount AS FLOAT) ELSE 0 END),0),
			COALESCE(SUM(CASE WHEN type IN ('withdrawal','transfer_out') THEN CAST(amount AS FLOAT) ELSE 0 END),0),
			CAST(COUNT(*) AS INT)
		 FROM transactions WHERE created_at >= @p1`, todayStart,
	).Scan(&s.TotalDepositsToday, &s.TotalWithdrawalsToday, &s.TotalTransactionsToday)

	jsonOK(w, s)
}

func (h *Handlers) GetRecentActivity(w http.ResponseWriter, r *http.Request) {
	limit := 10
	if l := r.URL.Query().Get("limit"); l != "" {
		if v, err := strconv.Atoi(l); err == nil {
			limit = v
		}
	}
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT TOP (@p1) t.id, t.account_id, a.account_number, a.account_type,
			u.first_name + ' ' + u.last_name,
			t.related_account_id, t.type, CAST(t.amount AS FLOAT), CAST(t.balance_after AS FLOAT), t.description, t.created_at
		 FROM transactions t
		 JOIN accounts a ON t.account_id = a.id
		 JOIN users u ON a.user_id = u.id
		 ORDER BY t.created_at DESC`, limit)
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	defer rows.Close()

	result := []models.TransactionWithAccount{}
	for rows.Next() {
		var t models.TransactionWithAccount
		var relID sql.NullInt64
		if err := rows.Scan(&t.ID, &t.AccountID, &t.AccountNumber, &t.AccountType, &t.UserName,
			&relID, &t.Type, &t.Amount, &t.BalanceAfter, &t.Description, &t.CreatedAt); err != nil {
			jsonError(w, 500, "Internal server error")
			return
		}
		if relID.Valid {
			v := int(relID.Int64)
			t.RelatedAccountID = &v
		}
		result = append(result, t)
	}
	jsonOK(w, result)
}
