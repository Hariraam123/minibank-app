package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
)

type Handlers struct {
	db *sql.DB
}

func New(db *sql.DB) *Handlers {
	return &Handlers{db: db}
}

func (h *Handlers) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/healthz", h.HealthCheck)

	mux.HandleFunc("POST /api/auth/login", h.Login)

	mux.HandleFunc("GET /api/users", h.ListUsers)
	mux.HandleFunc("POST /api/users", h.CreateUser)
	mux.HandleFunc("GET /api/users/{userId}", h.GetUser)
	mux.HandleFunc("GET /api/users/{userId}/accounts", h.GetUserAccounts)
	mux.HandleFunc("GET /api/users/{userId}/summary", h.GetUserSummary)

	mux.HandleFunc("GET /api/accounts", h.ListAccounts)
	mux.HandleFunc("POST /api/accounts", h.CreateAccount)
	mux.HandleFunc("GET /api/accounts/{accountId}", h.GetAccount)
	mux.HandleFunc("GET /api/accounts/{accountId}/transactions", h.GetAccountTransactions)

	mux.HandleFunc("GET /api/transactions", h.ListTransactions)
	mux.HandleFunc("POST /api/transactions/deposit", h.Deposit)
	mux.HandleFunc("POST /api/transactions/withdraw", h.Withdraw)
	mux.HandleFunc("POST /api/transactions/transfer", h.Transfer)

	mux.HandleFunc("GET /api/dashboard/summary", h.GetDashboardSummary)
	mux.HandleFunc("GET /api/dashboard/recent-activity", h.GetRecentActivity)
}

func (h *Handlers) HealthCheck(w http.ResponseWriter, r *http.Request) {
	jsonOK(w, map[string]string{"status": "ok"})
}

func jsonOK(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(v)
}

func jsonCreated(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(v)
}

func jsonError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func decode(r *http.Request, v any) error {
	return json.NewDecoder(r.Body).Decode(v)
}
