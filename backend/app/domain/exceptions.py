class DomainError(Exception):
    """Base exception for all domain and application errors."""

    def __init__(self, message: str, code: str = "domain_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class UnauthorizedError(DomainError):
    """Raised when authentication is missing or invalid."""

    def __init__(self, message: str = "Authentication required.") -> None:
        super().__init__(message, code="unauthorized")


class ForbiddenEmailError(DomainError):
    """Raised when an authenticated email is not in ALLOWED_EMAILS."""

    def __init__(self, email: str) -> None:
        super().__init__(
            f"Access denied: '{email}' is not authorized to use this agent.",
            code="forbidden_email",
        )


class TokenCipherError(DomainError):
    """Raised when encrypting or decrypting OAuth tokens fails."""

    def __init__(self, message: str = "Failed to process encrypted credentials.") -> None:
        super().__init__(message, code="token_cipher_error")


class AccountNotFoundError(DomainError):
    """Raised when a sender account does not exist for the user."""

    def __init__(self, message: str = "Connected Gmail account not found.") -> None:
        super().__init__(message, code="account_not_found")


class ProviderAuthError(DomainError):
    """Raised when the email provider rejects credentials or requires re-auth."""

    def __init__(self, message: str = "Gmail authorization expired or revoked.") -> None:
        super().__init__(message, code="provider_auth_error")


class ProviderRateLimitError(DomainError):
    """Raised when the email provider returns a transient rate-limit response."""

    def __init__(self, message: str = "Email provider rate limit reached.") -> None:
        super().__init__(message, code="provider_rate_limit")


class ProviderPermanentError(DomainError):
    """Raised when the email provider rejects a message permanently."""

    def __init__(self, message: str) -> None:
        super().__init__(message, code="provider_permanent_error")


class QuotaExceededError(DomainError):
    """Raised when sending would exceed the configured daily send limit."""

    def __init__(self, message: str) -> None:
        super().__init__(message, code="quota_exceeded")


class ValidationError(DomainError):
    """Raised when domain input validation fails."""

    def __init__(self, message: str) -> None:
        super().__init__(message, code="validation_error")
