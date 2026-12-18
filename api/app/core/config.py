from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# a password bots cannot guess in the attempts the ban leaves them
ADMIN_PASSWORD_MIN = 16


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: Literal["development", "test", "production"] = "development"

    database_url: str = "postgresql+asyncpg://bazarcito:bazarcito@localhost:5432/bazarcito"
    redis_url: str = "redis://localhost:6379/0"

    secret_key: str = "dev-secret"

    # Admin access (admin spec §1): Google sign-in for whitelisted emails, 30-day sessions.
    google_client_id: str = ""
    session_days: int = 30
    login_attempts_per_ip: int = 20  # per 10 minutes
    # Local development without a Google client: sign in by a whitelisted email. Never in production.
    admin_dev_login: bool = False
    # While the site is being built (owner, 2026-12-05): /admin by a name and a long password from the
    # server's .env, signed in as the first active admin. Empty password = off.
    admin_login: str = "admin"
    admin_password: str = ""

    # New visitor accounts (sign-in by email code or Google). Off = only existing accounts and the team
    # sign in; the owner closed sign-ups while the site is protected against bots (2026-12-12).
    registration_open: bool = True

    # Applications (spec §9, §10)
    privacy_policy_version: str = "2026-09-19"
    applications_per_ip_per_hour: int = 5
    # GDPR (admin spec §9): closed applications lose their personal data after this many months
    anonymize_after_months: int = 24

    # Photos of ads: where the files live. Caddy serves this folder at /media/*, so a photo's URL path
    # matches its path here.
    media_root: str = "/app/media"
    # a person may post this many ads; a limit keeps one account from flooding a section
    listings_per_user: int = 30
    listing_days: int = 30

    # IndexNow (Bing, Yandex and others): a random key, also served at /{key}.txt; empty = off
    indexnow_key: str = ""

    # Paying by card (Stripe). Empty = the site works and the price list is shown, but the card
    # button says "not available yet"; the team can still mark a transfer as received by hand.
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""

    # Email: sign-in codes and notifications. Resend (an API key) or a plain SMTP server;
    # with neither, letters are written to the log (local development).
    mail_from: str = "Citobazar <no-reply@citobazar.com>"
    # news and offers come from info@, the support team's letters from support@ (replies reach the team)
    mail_from_info: str = "Citobazar <info@citobazar.com>"
    mail_from_support: str = "Citobazar <support@citobazar.com>"
    # shown at the foot of every letter: no-reply cannot be answered, people need somewhere to write
    support_email: str = "support@citobazar.com"
    resend_api_key: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    # Cloudflare Turnstile on the public forms (anti-bot); empty = off (honeypot and IP limits still work)
    turnstile_secret_key: str = ""
    public_site_url: str = "http://localhost:3000"

    # Database connections per API process, and how long a request may wait for one before the answer
    # is "busy" (503). Small on purpose: the server is small, and a long queue of waiting requests is
    # what took the site down on 2026-12-12.
    db_pool_size: int = 5
    db_max_overflow: int = 3
    db_pool_timeout: float = 2.0
    # list searches running at once per API process; more are refused at once with 503
    search_concurrency: int = 4

    # TTLs from the spec (section 7, 9)
    facets_cache_ttl: int = 60
    suggest_cache_ttl: int = 600
    taxonomy_cache_ttl: int = 300

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @model_validator(mode="after")
    def _check_secret(self) -> "Settings":
        weak = self.secret_key in {"dev-secret", "change-me"} or len(self.secret_key) < 32
        if self.is_production and weak:
            raise ValueError("SECRET_KEY must be a random string of at least 32 chars in production")
        if self.is_production and self.admin_dev_login:
            raise ValueError("ADMIN_DEV_LOGIN signs in without Google and must stay off in production")
        if self.is_production and self.admin_password and len(self.admin_password) < ADMIN_PASSWORD_MIN:
            raise ValueError(f"ADMIN_PASSWORD must be at least {ADMIN_PASSWORD_MIN} chars in production")
        return self


settings = Settings()
