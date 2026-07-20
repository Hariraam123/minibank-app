package handlers

import (
	"database/sql"
	"net/http"

	"golang.org/x/crypto/bcrypt"

	"minibank/internal/models"
)

// Login verifies email/password against dbo.users (role="customer") or
// dbo.employees (role="employee") and returns the matched identity. No
// session/token is issued — the frontend just needs the resolved id/name to
// drive its own client-side session, so a single stateless check per login
// attempt is enough for this app's scope.
func (h *Handlers) Login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if err := decode(r, &body); err != nil {
		jsonError(w, 400, "Invalid JSON")
		return
	}
	if body.Email == "" || body.Password == "" {
		jsonError(w, 400, "email and password are required")
		return
	}
	if body.Role != "customer" && body.Role != "employee" {
		jsonError(w, 400, `role must be "customer" or "employee"`)
		return
	}

	table := "users"
	if body.Role == "employee" {
		table = "employees"
	}

	var id int
	var firstName, lastName string
	var hash sql.NullString
	err := h.db.QueryRowContext(r.Context(),
		`SELECT id, first_name, last_name, password_hash FROM `+table+` WHERE email=@p1`, body.Email,
	).Scan(&id, &firstName, &lastName, &hash)
	if err == sql.ErrNoRows {
		jsonError(w, 401, "Invalid email or password")
		return
	}
	if err != nil {
		jsonError(w, 500, "Internal server error")
		return
	}

	if !hash.Valid || bcrypt.CompareHashAndPassword([]byte(hash.String), []byte(body.Password)) != nil {
		jsonError(w, 401, "Invalid email or password")
		return
	}

	jsonOK(w, models.LoginResult{ID: id, FirstName: firstName, LastName: lastName, Email: body.Email, Role: body.Role})
}
