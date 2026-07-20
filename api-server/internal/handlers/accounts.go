package handlers

import (
	"database/sql"
	"net/http"
	"strconv"

	"minibank/internal/models"
)

func (h *Handlers) ListAccounts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT id, user_id, account_number, account_type, CAST(balance AS FLOAT), status, created_at
		 FROM accounts ORDER BY created_at`)
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	defer rows.Close()

	accounts := []models.Account{}
	for rows.Next() {
		var a models.Account
		if err := rows.Scan(&a.ID, &a.UserID, &a.AccountNumber, &a.AccountType, &a.Balance, &a.Status, &a.CreatedAt); err != nil {
			jsonError(w, 500, "Internal server error")
			return
		}
		accounts = append(accounts, a)
	}
	jsonOK(w, accounts)
}

func (h *Handlers) CreateAccount(w http.ResponseWriter, r *http.Request) {
	var body struct {
		UserID         int     `json:"userId"`
		AccountType    string  `json:"accountType"`
		InitialDeposit float64 `json:"initialDeposit"`
	}
	if err := decode(r, &body); err != nil {
		jsonError(w, 400, "Invalid JSON")
		return
	}
	if body.UserID == 0 {
		jsonError(w, 400, "userId is required")
		return
	}
	if body.AccountType != "checking" && body.AccountType != "savings" {
		jsonError(w, 400, "accountType must be checking or savings")
		return
	}

	ctx := r.Context()
	accountNumber := generateAccountNumber()
	var a models.Account
	err := h.db.QueryRowContext(ctx,
		`INSERT INTO accounts (user_id, account_number, account_type, balance, status)
		 OUTPUT INSERTED.id, INSERTED.user_id, INSERTED.account_number, INSERTED.account_type, CAST(INSERTED.balance AS FLOAT), INSERTED.status, INSERTED.created_at
		 VALUES (@p1,@p2,@p3,@p4,'active')`,
		body.UserID, accountNumber, body.AccountType, body.InitialDeposit,
	).Scan(&a.ID, &a.UserID, &a.AccountNumber, &a.AccountType, &a.Balance, &a.Status, &a.CreatedAt)
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}

	if body.InitialDeposit > 0 {
		h.db.ExecContext(ctx,
			`INSERT INTO transactions (account_id, type, amount, balance_after, description)
			 VALUES (@p1,'deposit',@p2,@p2,'Initial deposit')`,
			a.ID, body.InitialDeposit)
	}
	jsonCreated(w, a)
}

func (h *Handlers) GetAccount(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("accountId"))
	if err != nil {
		jsonError(w, 400, "Invalid accountId")
		return
	}
	var a models.Account
	err = h.db.QueryRowContext(r.Context(),
		`SELECT id, user_id, account_number, account_type, CAST(balance AS FLOAT), status, created_at
		 FROM accounts WHERE id=@p1`, id,
	).Scan(&a.ID, &a.UserID, &a.AccountNumber, &a.AccountType, &a.Balance, &a.Status, &a.CreatedAt)
	if err == sql.ErrNoRows {
		jsonError(w, 404, "Account not found")
		return
	}
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	jsonOK(w, a)
}

func (h *Handlers) GetAccountTransactions(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("accountId"))
	if err != nil {
		jsonError(w, 400, "Invalid accountId")
		return
	}
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT id, account_id, related_account_id, type, CAST(amount AS FLOAT), CAST(balance_after AS FLOAT), description, created_at
		 FROM transactions WHERE account_id=@p1 ORDER BY created_at`, id)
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
