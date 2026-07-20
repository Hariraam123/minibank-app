package handlers

import (
	"database/sql"
	"net/http"
	"strconv"

	"minibank/internal/models"
)

func (h *Handlers) ListTransactions(w http.ResponseWriter, r *http.Request) {
	limit := 50
	offset := 0
	if l := r.URL.Query().Get("limit"); l != "" {
		if v, err := strconv.Atoi(l); err == nil {
			limit = v
		}
	}
	if o := r.URL.Query().Get("offset"); o != "" {
		if v, err := strconv.Atoi(o); err == nil {
			offset = v
		}
	}
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT id, account_id, related_account_id, type, CAST(amount AS FLOAT), CAST(balance_after AS FLOAT), description, created_at
		 FROM transactions ORDER BY created_at DESC OFFSET @p2 ROWS FETCH NEXT @p1 ROWS ONLY`, limit, offset)
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	defer rows.Close()

	txns := []models.Transaction{}
	for rows.Next() {
		var t models.Transaction
		var relID sql.NullInt64
		if err := rows.Scan(&t.ID, &t.AccountID, &relID, &t.Type, &t.Amount, &t.BalanceAfter, &t.Description, &t.CreatedAt); err != nil {
			jsonError(w, 500, "Internal server error")
			return
		}
		if relID.Valid {
			v := int(relID.Int64)
			t.RelatedAccountID = &v
		}
		txns = append(txns, t)
	}
	jsonOK(w, txns)
}

func (h *Handlers) Deposit(w http.ResponseWriter, r *http.Request) {
	var body struct {
		AccountID   int     `json:"accountId"`
		Amount      float64 `json:"amount"`
		Description string  `json:"description"`
	}
	if err := decode(r, &body); err != nil || body.AccountID == 0 || body.Amount <= 0 || body.Description == "" {
		jsonError(w, 400, "accountId, amount (>0), and description are required")
		return
	}
	ctx := r.Context()

	var balance float64
	var status string
	err := h.db.QueryRowContext(ctx, `SELECT CAST(balance AS FLOAT), status FROM accounts WHERE id=@p1`, body.AccountID).
		Scan(&balance, &status)
	if err == sql.ErrNoRows {
		jsonError(w, 404, "Account not found")
		return
	}
	if err != nil || status != "active" {
		jsonError(w, 400, "Account is not active")
		return
	}

	newBalance := balance + body.Amount
	h.db.ExecContext(ctx, `UPDATE accounts SET balance=@p1 WHERE id=@p2`, newBalance, body.AccountID)

	var t models.Transaction
	h.db.QueryRowContext(ctx,
		`INSERT INTO transactions (account_id, type, amount, balance_after, description)
		 OUTPUT INSERTED.id, INSERTED.account_id, INSERTED.related_account_id, INSERTED.type, CAST(INSERTED.amount AS FLOAT), CAST(INSERTED.balance_after AS FLOAT), INSERTED.description, INSERTED.created_at
		 VALUES (@p1,'deposit',@p2,@p3,@p4)`,
		body.AccountID, body.Amount, newBalance, body.Description,
	).Scan(&t.ID, &t.AccountID, &t.RelatedAccountID, &t.Type, &t.Amount, &t.BalanceAfter, &t.Description, &t.CreatedAt)

	jsonCreated(w, t)
}

func (h *Handlers) Withdraw(w http.ResponseWriter, r *http.Request) {
	var body struct {
		AccountID   int     `json:"accountId"`
		Amount      float64 `json:"amount"`
		Description string  `json:"description"`
	}
	if err := decode(r, &body); err != nil || body.AccountID == 0 || body.Amount <= 0 || body.Description == "" {
		jsonError(w, 400, "accountId, amount (>0), and description are required")
		return
	}
	ctx := r.Context()

	var balance float64
	var status string
	err := h.db.QueryRowContext(ctx, `SELECT CAST(balance AS FLOAT), status FROM accounts WHERE id=@p1`, body.AccountID).
		Scan(&balance, &status)
	if err == sql.ErrNoRows {
		jsonError(w, 404, "Account not found")
		return
	}
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	if status != "active" {
		jsonError(w, 400, "Account is not active")
		return
	}
	if balance < body.Amount {
		jsonError(w, 400, "Insufficient funds")
		return
	}

	newBalance := balance - body.Amount
	h.db.ExecContext(ctx, `UPDATE accounts SET balance=@p1 WHERE id=@p2`, newBalance, body.AccountID)

	var t models.Transaction
	h.db.QueryRowContext(ctx,
		`INSERT INTO transactions (account_id, type, amount, balance_after, description)
		 OUTPUT INSERTED.id, INSERTED.account_id, INSERTED.related_account_id, INSERTED.type, CAST(INSERTED.amount AS FLOAT), CAST(INSERTED.balance_after AS FLOAT), INSERTED.description, INSERTED.created_at
		 VALUES (@p1,'withdrawal',@p2,@p3,@p4)`,
		body.AccountID, body.Amount, newBalance, body.Description,
	).Scan(&t.ID, &t.AccountID, &t.RelatedAccountID, &t.Type, &t.Amount, &t.BalanceAfter, &t.Description, &t.CreatedAt)

	jsonCreated(w, t)
}

func (h *Handlers) Transfer(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FromAccountID int     `json:"fromAccountId"`
		ToAccountID   int     `json:"toAccountId"`
		Amount        float64 `json:"amount"`
		Description   string  `json:"description"`
	}
	if err := decode(r, &body); err != nil || body.FromAccountID == 0 || body.ToAccountID == 0 || body.Amount <= 0 {
		jsonError(w, 400, "fromAccountId, toAccountId, amount (>0), and description are required")
		return
	}
	if body.FromAccountID == body.ToAccountID {
		jsonError(w, 400, "Cannot transfer to the same account")
		return
	}
	ctx := r.Context()

	var fromBalance float64
	var fromStatus string
	err := h.db.QueryRowContext(ctx, `SELECT CAST(balance AS FLOAT), status FROM accounts WHERE id=@p1`, body.FromAccountID).
		Scan(&fromBalance, &fromStatus)
	if err == sql.ErrNoRows {
		jsonError(w, 404, "Source account not found")
		return
	}
	if err != nil || fromStatus != "active" {
		jsonError(w, 400, "Source account is not active")
		return
	}
	if fromBalance < body.Amount {
		jsonError(w, 400, "Insufficient funds")
		return
	}

	var toBalance float64
	var toStatus string
	err = h.db.QueryRowContext(ctx, `SELECT CAST(balance AS FLOAT), status FROM accounts WHERE id=@p1`, body.ToAccountID).
		Scan(&toBalance, &toStatus)
	if err == sql.ErrNoRows {
		jsonError(w, 404, "Destination account not found")
		return
	}
	if err != nil || toStatus != "active" {
		jsonError(w, 400, "Destination account is not active")
		return
	}

	newFrom := fromBalance - body.Amount
	newTo := toBalance + body.Amount

	h.db.ExecContext(ctx, `UPDATE accounts SET balance=@p1 WHERE id=@p2`, newFrom, body.FromAccountID)
	h.db.ExecContext(ctx, `UPDATE accounts SET balance=@p1 WHERE id=@p2`, newTo, body.ToAccountID)

	var debit, credit models.Transaction
	var relDebit, relCredit sql.NullInt64
	h.db.QueryRowContext(ctx,
		`INSERT INTO transactions (account_id, related_account_id, type, amount, balance_after, description)
		 OUTPUT INSERTED.id, INSERTED.account_id, INSERTED.related_account_id, INSERTED.type, CAST(INSERTED.amount AS FLOAT), CAST(INSERTED.balance_after AS FLOAT), INSERTED.description, INSERTED.created_at
		 VALUES (@p1,@p2,'transfer_out',@p3,@p4,@p5)`,
		body.FromAccountID, body.ToAccountID, body.Amount, newFrom, body.Description,
	).Scan(&debit.ID, &debit.AccountID, &relDebit, &debit.Type, &debit.Amount, &debit.BalanceAfter, &debit.Description, &debit.CreatedAt)
	if relDebit.Valid {
		v := int(relDebit.Int64)
		debit.RelatedAccountID = &v
	}

	h.db.QueryRowContext(ctx,
		`INSERT INTO transactions (account_id, related_account_id, type, amount, balance_after, description)
		 OUTPUT INSERTED.id, INSERTED.account_id, INSERTED.related_account_id, INSERTED.type, CAST(INSERTED.amount AS FLOAT), CAST(INSERTED.balance_after AS FLOAT), INSERTED.description, INSERTED.created_at
		 VALUES (@p1,@p2,'transfer_in',@p3,@p4,@p5)`,
		body.ToAccountID, body.FromAccountID, body.Amount, newTo, body.Description,
	).Scan(&credit.ID, &credit.AccountID, &relCredit, &credit.Type, &credit.Amount, &credit.BalanceAfter, &credit.Description, &credit.CreatedAt)
	if relCredit.Valid {
		v := int(relCredit.Int64)
		credit.RelatedAccountID = &v
	}

	jsonCreated(w, map[string]any{"debitTransaction": debit, "creditTransaction": credit})
}
