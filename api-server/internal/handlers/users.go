package handlers

import (
	"database/sql"
	"fmt"
	"math/rand"
	"net/http"
	"strconv"
	"strings"

	"minibank/internal/models"
)

func (h *Handlers) ListUsers(w http.ResponseWriter, r *http.Request) {
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT id, first_name, last_name, email, phone, address, created_at FROM users ORDER BY created_at`)
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	defer rows.Close()

	users := []models.User{}
	for rows.Next() {
		var u models.User
		if err := rows.Scan(&u.ID, &u.FirstName, &u.LastName, &u.Email, &u.Phone, &u.Address, &u.CreatedAt); err != nil {
			jsonError(w, 500, "Internal server error")
			return
		}
		users = append(users, u)
	}
	jsonOK(w, users)
}

func (h *Handlers) CreateUser(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FirstName string `json:"firstName"`
		LastName  string `json:"lastName"`
		Email     string `json:"email"`
		Phone     string `json:"phone"`
		Address   string `json:"address"`
	}
	if err := decode(r, &body); err != nil {
		jsonError(w, 400, "Invalid JSON")
		return
	}
	if body.FirstName == "" || body.LastName == "" || body.Email == "" {
		jsonError(w, 400, "firstName, lastName, and email are required")
		return
	}

	var u models.User
	err := h.db.QueryRowContext(r.Context(),
		`INSERT INTO users (first_name, last_name, email, phone, address)
		 VALUES ($1,$2,$3,$4,$5)
		 RETURNING id, first_name, last_name, email, phone, address, created_at`,
		body.FirstName, body.LastName, body.Email, body.Phone, body.Address,
	).Scan(&u.ID, &u.FirstName, &u.LastName, &u.Email, &u.Phone, &u.Address, &u.CreatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "unique") {
			jsonError(w, 400, "Email already registered")
			return
		}
		jsonError(w, 500, "Internal server error")
		return
	}
	jsonCreated(w, u)
}

func (h *Handlers) GetUser(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("userId"))
	if err != nil {
		jsonError(w, 400, "Invalid userId")
		return
	}
	var u models.User
	err = h.db.QueryRowContext(r.Context(),
		`SELECT id, first_name, last_name, email, phone, address, created_at FROM users WHERE id=$1`, id,
	).Scan(&u.ID, &u.FirstName, &u.LastName, &u.Email, &u.Phone, &u.Address, &u.CreatedAt)
	if err == sql.ErrNoRows {
		jsonError(w, 404, "User not found")
		return
	}
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}
	jsonOK(w, u)
}

func (h *Handlers) GetUserAccounts(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("userId"))
	if err != nil {
		jsonError(w, 400, "Invalid userId")
		return
	}
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT id, user_id, account_number, account_type, balance::float8, status, created_at
		 FROM accounts WHERE user_id=$1 ORDER BY created_at`, id)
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

func (h *Handlers) GetUserSummary(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("userId"))
	if err != nil {
		jsonError(w, 400, "Invalid userId")
		return
	}
	ctx := r.Context()

	rows, err := h.db.QueryContext(ctx,
		`SELECT id, user_id, account_number, account_type, balance::float8, status, created_at
		 FROM accounts WHERE user_id=$1`, id)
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
	rows.Close()

	var totalBalance, totalDeposits, totalWithdrawals float64
	for _, a := range accounts {
		totalBalance += a.Balance
		var deps, wds float64
		h.db.QueryRowContext(ctx,
			`SELECT
				COALESCE(SUM(CASE WHEN type IN ('deposit','transfer_in') THEN amount::float8 ELSE 0 END),0),
				COALESCE(SUM(CASE WHEN type IN ('withdrawal','transfer_out') THEN amount::float8 ELSE 0 END),0)
			 FROM transactions WHERE account_id=$1`, a.ID,
		).Scan(&deps, &wds)
		totalDeposits += deps
		totalWithdrawals += wds
	}

	jsonOK(w, models.UserSummary{
		UserID:           id,
		TotalBalance:     totalBalance,
		AccountCount:     len(accounts),
		TotalDeposits:    totalDeposits,
		TotalWithdrawals: totalWithdrawals,
		Accounts:         accounts,
	})
}

func generateAccountNumber() string {
	return fmt.Sprintf("MB%010d", rand.Intn(10_000_000_000))
}
