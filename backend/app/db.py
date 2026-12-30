"""Database engine and tables (SQLite locally, Supabase Postgres via DATABASE_URL)."""
from datetime import datetime, timezone

from sqlalchemy import (JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint,
                        create_engine, text)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from . import settings

engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {},
    pool_pre_ping=True,
)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(40), default="")
    password_hash: Mapped[str] = mapped_column(String(300))
    role: Mapped[str] = mapped_column(String(20), default="customer")  # customer | admin (T12)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Material(Base):
    __tablename__ = "materials"
    code: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    color: Mapped[str] = mapped_column(String(20))
    edge: Mapped[str] = mapped_column(String(20))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class CatalogModel(Base):
    __tablename__ = "catalog_models"
    id: Mapped[int] = mapped_column(primary_key=True)
    category: Mapped[str] = mapped_column(String(20))  # wardrobe | walkin
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    template: Mapped[dict] = mapped_column(JSON)
    fixed_price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class RuleSet(Base):
    """Versioned business rules: kind = constraints | pricing. The newest version is active."""
    __tablename__ = "rule_sets"
    __table_args__ = (UniqueConstraint("kind", "version"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(20), index=True)
    version: Mapped[int] = mapped_column(Integer)
    data: Mapped[dict] = mapped_column(JSON)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Configuration(Base):
    __tablename__ = "configurations"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    guest_token: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model_id: Mapped[int | None] = mapped_column(ForeignKey("catalog_models.id"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    data: Mapped[dict] = mapped_column(JSON)
    saved: Mapped[bool] = mapped_column(Boolean, default=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False)  # true once submitted as an order
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ConfigurationVersion(Base):
    __tablename__ = "configuration_versions"
    __table_args__ = (UniqueConstraint("config_id", "version"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    config_id: Mapped[str] = mapped_column(ForeignKey("configurations.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    data: Mapped[dict] = mapped_column(JSON)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    source: Mapped[str] = mapped_column(String(20))  # manual | agent | admin | create
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Quote(Base):
    __tablename__ = "quotes"
    id: Mapped[int] = mapped_column(primary_key=True)
    config_id: Mapped[str] = mapped_column(ForeignKey("configurations.id"), index=True)
    config_version: Mapped[int] = mapped_column(Integer)
    pricing_version: Mapped[int] = mapped_column(Integer)
    lines: Mapped[list] = mapped_column(JSON)
    total: Mapped[int] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(8))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    config_id: Mapped[str] = mapped_column(ForeignKey("configurations.id"))
    submitted_version: Mapped[int] = mapped_column(Integer)
    current_version: Mapped[int] = mapped_column(Integer)
    current_quote_id: Mapped[int] = mapped_column(ForeignKey("quotes.id"))
    status: Mapped[str] = mapped_column(String(40), index=True)
    carpenter_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ProfessionalReview(Base):
    __tablename__ = "professional_reviews"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    config_version: Mapped[int] = mapped_column(Integer)
    quote_id: Mapped[int] = mapped_column(ForeignKey("quotes.id"))
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    outcome: Mapped[str] = mapped_column(String(20))  # approved | revised
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CustomerAcceptance(Base):
    __tablename__ = "customer_acceptances"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    config_version: Mapped[int] = mapped_column(Integer)
    quote_id: Mapped[int] = mapped_column(ForeignKey("quotes.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    quote_id: Mapped[int] = mapped_column(ForeignKey("quotes.id"))
    config_version: Mapped[int] = mapped_column(Integer)
    amount: Mapped[int] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(8))
    provider_ref: Mapped[str] = mapped_column(String(80), unique=True)
    url: Mapped[str] = mapped_column(String(400))
    status: Mapped[str] = mapped_column(String(20))  # pending | paid | failed | superseded
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PaymentEvent(Base):
    __tablename__ = "payment_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(120), unique=True)
    provider_ref: Mapped[str] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(20))
    result: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    action: Mapped[str] = mapped_column(String(60))
    resource: Mapped[str] = mapped_column(String(80))
    meta: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Conversation(Base):
    """Agent conversation bound to one configuration. Content retention policy is TBD (T14)."""
    __tablename__ = "conversations"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    config_id: Mapped[str] = mapped_column(ForeignKey("configurations.id"), index=True)
    messages: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AccessibilityRequest(Base):
    """A customer's accessibility complaint or request (IS 5568 statement contact). Answer within 60 days."""
    __tablename__ = "accessibility_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(200), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    page: Mapped[str] = mapped_column(String(300), default="")
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | handled
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


# Roles behind Supabase's public Data API: a visitor with the publishable key, and a signed-in Supabase user.
CLIENT_ROLES = ("anon", "authenticated")
_ALL = {"r": "SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER", "S": "USAGE, SELECT, UPDATE"}


def create_tables(bind=engine) -> None:
    """Creates missing tables and closes them to direct access. One transaction, so no table is ever open in between."""
    with bind.begin() as conn:
        Base.metadata.create_all(conn)
        if conn.dialect.name == "postgresql":
            lock_down(conn)


def lock_down(conn) -> None:
    """Row Level Security with no policies on every table of the app, and no grants for the client roles.

    Only the server reads and writes data. It connects as the owner of the tables, which RLS does not limit,
    so permissions inside the API stay the server's job. Changes only what is still open: ALTER TABLE takes a full lock.
    """
    schema = conn.scalar(text("SELECT current_schema()"))
    quote = conn.dialect.identifier_preparer.quote
    roles = conn.scalars(text("SELECT rolname FROM pg_roles WHERE rolname = ANY(:r)"), {"r": list(CLIENT_ROLES)}).all()
    objects = conn.execute(text(
        "SELECT c.oid, c.relname, c.relkind::text, c.relrowsecurity FROM pg_class c "
        "WHERE c.relnamespace = CAST(:s AS regnamespace) AND (c.relname = ANY(:t) OR c.oid IN ("
        "  SELECT d.objid FROM pg_depend d JOIN pg_class t ON t.oid = d.refobjid "
        "  WHERE d.classid = 'pg_class'::regclass AND t.relnamespace = c.relnamespace AND t.relname = ANY(:t))) "
        "AND c.relkind IN ('r', 'S')"), {"s": quote(schema), "t": list(Base.metadata.tables)}).all()
    missed = set(Base.metadata.tables) - {name for _, name, kind, _ in objects if kind == "r"}
    if missed:  # e.g. they live in another schema of the search path: refuse to start rather than leave them open
        raise RuntimeError(f"Tables not closed to direct access in schema {schema}: {', '.join(sorted(missed))}")
    for oid, name, kind, has_rls in objects:
        target = f"{quote(schema)}.{quote(name)}"
        if kind == "r" and not has_rls:
            conn.execute(text(f"ALTER TABLE {target} ENABLE ROW LEVEL SECURITY"))
        check = "has_table_privilege" if kind == "r" else "has_sequence_privilege"
        if any(conn.scalar(text(f"SELECT {check}(CAST(:r AS name), CAST(:o AS oid), :p)"), {"r": r, "o": oid, "p": _ALL[kind]}) for r in roles):
            what = "TABLE" if kind == "r" else "SEQUENCE"
            conn.execute(text(f"REVOKE ALL ON {what} {target} FROM PUBLIC, {', '.join(map(quote, roles))}"))


def audit(db, actor_id: int | None, action: str, resource: str, **meta) -> None:
    db.add(AuditEvent(actor_id=actor_id, action=action, resource=resource, meta=meta))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
