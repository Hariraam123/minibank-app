package models

import "time"

type User struct {
	ID        int       `json:"id"`
	FirstName string    `json:"firstName"`
	LastName  string    `json:"lastName"`
	Email     string    `json:"email"`
	Phone     string    `json:"phone"`
	Address   string    `json:"address"`
	CreatedAt time.Time `json:"createdAt"`
}

type Account struct {
	ID            int       `json:"id"`
	UserID        int       `json:"userId"`
	AccountNumber string    `json:"accountNumber"`
	AccountType   string    `json:"accountType"`
	Balance       float64   `json:"balance"`
	Status        string    `json:"status"`
	CreatedAt     time.Time `json:"createdAt"`
}

type Transaction struct {
	ID               int       `json:"id"`
	AccountID        int       `json:"accountId"`
	RelatedAccountID *int      `json:"relatedAccountId"`
	Type             string    `json:"type"`
	Amount           float64   `json:"amount"`
	BalanceAfter     float64   `json:"balanceAfter"`
	Description      string    `json:"description"`
	CreatedAt        time.Time `json:"createdAt"`
}

type TransactionWithAccount struct {
	ID               int       `json:"id"`
	AccountID        int       `json:"accountId"`
	AccountNumber    string    `json:"accountNumber"`
	AccountType      string    `json:"accountType"`
	UserName         string    `json:"userName"`
	RelatedAccountID *int      `json:"relatedAccountId"`
	Type             string    `json:"type"`
	Amount           float64   `json:"amount"`
	BalanceAfter     float64   `json:"balanceAfter"`
	Description      string    `json:"description"`
	CreatedAt        time.Time `json:"createdAt"`
}

type UserSummary struct {
	UserID          int       `json:"userId"`
	TotalBalance    float64   `json:"totalBalance"`
	AccountCount    int       `json:"accountCount"`
	TotalDeposits   float64   `json:"totalDeposits"`
	TotalWithdrawals float64  `json:"totalWithdrawals"`
	Accounts        []Account `json:"accounts"`
}

type Employee struct {
	ID        int       `json:"id"`
	FirstName string    `json:"firstName"`
	LastName  string    `json:"lastName"`
	Email     string    `json:"email"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"createdAt"`
}

type LoginResult struct {
	ID        int    `json:"id"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
	Email     string `json:"email"`
	Role      string `json:"role"`
}

type DashboardSummary struct {
	TotalCustomers         int     `json:"totalCustomers"`
	TotalAccounts          int     `json:"totalAccounts"`
	TotalDepositsToday     float64 `json:"totalDepositsToday"`
	TotalWithdrawalsToday  float64 `json:"totalWithdrawalsToday"`
	TotalTransactionsToday int     `json:"totalTransactionsToday"`
	TotalBalance           float64 `json:"totalBalance"`
	CheckingBalance        float64 `json:"checkingBalance"`
	SavingsBalance         float64 `json:"savingsBalance"`
}
