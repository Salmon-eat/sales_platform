"""Tariffs: plans, paid extras, the free start period, promo codes, commissions, subscriptions

The client's monetization proposal of 2026-12-18 (spec §7, §12, §13): Citobazar's own plans for
publishing ads, the Citobazar PRO plans of the ANDEHUD team, the team's separate services with price
ranges, and paid promotions. Prices move from code into tables so the admin changes them without a
programmer; orders and subscriptions keep the price they were made at.

- plans, products, start_offers, promo_codes, commissions, subscriptions;
- orders.promo_code_id; orders.provider may now be "promo" (a code took the whole price);
- orders.effect: what an order switches on, copied from the product (old orders: from their key);
- tariff_price_changes: the append-only history of price changes;
- seeds: the prices from the client's proposal. The old promotions keep their keys, so unpaid old
  orders still resolve; "highlight for 7 days" and "top for 7 days" get the new prices, the plain
  "bump" is kept but switched off. Commissions are all off.

Revision ID: 0072
Revises: 0071
Create Date: 2026-12-18
"""

from collections.abc import Sequence
from datetime import date

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0072"
down_revision: str | None = "0071"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LANGS = ("es", "en", "pt", "fr", "de", "uk", "ru")


def _l(*texts: str) -> dict[str, str]:
    return dict(zip(LANGS, texts, strict=True))


def _same(text: str) -> dict[str, str]:
    return dict.fromkeys(LANGS, text)


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


PLANS = [
    # Citobazar: publishing ads
    dict(
        key="basic",
        line="citobazar",
        price=0,
        period=None,
        max_ads=None,
        highlighted=False,
        action="post",
        active=True,
        sort=10,
        name=_l("Básico", "Basic", "Básico", "Basique", "Basis", "Базовий", "Базовый"),
        features=[
            _l(
                "Publicación de anuncios",
                "Publishing ads",
                "Publicação de anúncios",
                "Publication d'annonces",
                "Anzeigen veröffentlichen",
                "Публікація оголошень",
                "Публикация объявлений",
            ),
        ],
    ),
    dict(
        key="professional",
        line="citobazar",
        price=2999,
        period="month",
        max_ads=10,
        highlighted=True,
        action="choose",
        active=True,
        sort=20,
        name=_l(
            "Profesional",
            "Professional",
            "Profissional",
            "Professionnel",
            "Professionell",
            "Професійний",
            "Профессиональный",
        ),
        features=[
            _l(
                "Hasta 10 anuncios activos",
                "Up to 10 active ads",
                "Até 10 anúncios ativos",
                "Jusqu'à 10 annonces actives",
                "Bis zu 10 aktive Anzeigen",
                "До 10 активних оголошень",
                "До 10 активных объявлений",
            ),
            _l(
                "Gestión de anuncios",
                "Ad management",
                "Gestão de anúncios",
                "Gestion des annonces",
                "Anzeigenverwaltung",
                "Керування оголошеннями",
                "Управление объявлениями",
            ),
        ],
    ),
    dict(
        key="business",
        line="citobazar",
        price=7999,
        period="month",
        max_ads=50,
        highlighted=False,
        action="choose",
        active=True,
        sort=30,
        name=_l(
            "Para empresas",
            "For companies",
            "Para empresas",
            "Pour les entreprises",
            "Für Unternehmen",
            "Для компаній",
            "Для компаний",
        ),
        features=[
            _l(
                "Hasta 50 anuncios activos",
                "Up to 50 active ads",
                "Até 50 anúncios ativos",
                "Jusqu'à 50 annonces actives",
                "Bis zu 50 aktive Anzeigen",
                "До 50 активних оголошень",
                "До 50 активных объявлений",
            ),
            _l(
                "Estadísticas",
                "Statistics",
                "Estatísticas",
                "Statistiques",
                "Statistiken",
                "Статистика",
                "Статистика",
            ),
            _l(
                "Gestión del catálogo",
                "Catalogue management",
                "Gestão do catálogo",
                "Gestion du catalogue",
                "Katalogverwaltung",
                "Керування каталогом",
                "Управление каталогом",
            ),
        ],
    ),
    dict(
        key="enterprise",
        line="citobazar",
        price=None,
        period=None,
        max_ads=None,
        highlighted=False,
        action="quote",
        active=False,
        sort=40,
        name=_l(
            "Empresarial",
            "Enterprise",
            "Empresarial",
            "Entreprise",
            "Enterprise",
            "Корпоративний",
            "Корпоративный",
        ),
        features=[
            _l(
                "Catálogos grandes",
                "Large catalogues",
                "Catálogos grandes",
                "Grands catalogues",
                "Große Kataloge",
                "Великі каталоги",
                "Большие каталоги",
            ),
            _l(
                "Condiciones individuales",
                "Individual terms",
                "Condições individuais",
                "Conditions individuelles",
                "Individuelle Konditionen",
                "Індивідуальні умови",
                "Индивидуальные условия",
            ),
        ],
    ),
    # Citobazar PRO: the ANDEHUD team's business services
    dict(
        key="pro_start",
        line="pro",
        price=9900,
        period="month",
        max_ads=None,
        highlighted=False,
        action="request",
        active=True,
        sort=10,
        name=_same("PRO START"),
        features=[
            _l(
                "Perfil de empresa",
                "Business profile",
                "Perfil empresarial",
                "Profil d'entreprise",
                "Unternehmensprofil",
                "Бізнес-профіль",
                "Бизнес-профиль",
            ),
            _l(
                "Gestión de publicaciones",
                "Listing management",
                "Gestão de publicações",
                "Gestion des publications",
                "Verwaltung der Anzeigen",
                "Керування публікаціями",
                "Управление публикациями",
            ),
            _l(
                "Soporte prioritario",
                "Priority support",
                "Suporte prioritário",
                "Support prioritaire",
                "Bevorzugter Support",
                "Пріоритетна підтримка",
                "Приоритетная поддержка",
            ),
        ],
    ),
    dict(
        key="pro_business",
        line="pro",
        price=29900,
        period="month",
        max_ads=None,
        highlighted=True,
        action="request",
        active=True,
        sort=20,
        name=_same("PRO BUSINESS"),
        features=[
            _l(
                "Todo lo de START",
                "Everything in START",
                "Tudo do START",
                "Tout START",
                "Alles aus START",
                "Усе з START",
                "Всё из START",
            ),
            _l(
                "Acceso a candidatos con su permiso",
                "Access to candidates with their permission",
                "Acesso a candidatos com a sua autorização",
                "Accès aux candidats avec leur accord",
                "Zugang zu Kandidaten mit deren Erlaubnis",
                "Доступ до кандидатів за дозволом",
                "Доступ к кандидатам с их разрешения",
            ),
            _l(
                "Promoción de la empresa",
                "Company promotion",
                "Promoção da empresa",
                "Promotion de l'entreprise",
                "Unternehmenswerbung",
                "Промоція компанії",
                "Продвижение компании",
            ),
            _l(
                "Consultor de negocio",
                "Business consultant",
                "Consultor de negócio",
                "Consultant d'affaires",
                "Unternehmensberater",
                "Бізнес-консультант",
                "Бизнес-консультант",
            ),
        ],
    ),
    dict(
        key="pro_premium",
        line="pro",
        price=59900,
        period="month",
        max_ads=None,
        highlighted=False,
        action="request",
        active=True,
        sort=30,
        name=_same("PRO PREMIUM"),
        features=[
            _l(
                "Todo lo de BUSINESS",
                "Everything in BUSINESS",
                "Tudo do BUSINESS",
                "Tout BUSINESS",
                "Alles aus BUSINESS",
                "Усе з BUSINESS",
                "Всё из BUSINESS",
            ),
            _l(
                "Gestor personal",
                "Personal manager",
                "Gestor pessoal",
                "Gestionnaire dédié",
                "Persönlicher Manager",
                "Персональний менеджер",
                "Персональный менеджер",
            ),
            _l(
                "Búsqueda activa de candidatos",
                "Active candidate search",
                "Procura ativa de candidatos",
                "Recherche active de candidats",
                "Aktive Kandidatensuche",
                "Активний пошук кандидатів",
                "Активный поиск кандидатов",
            ),
            _l(
                "Estrategia de crecimiento",
                "Growth strategy",
                "Estratégia de crescimento",
                "Stratégie de croissance",
                "Wachstumsstrategie",
                "Стратегія зростання",
                "Стратегия роста",
            ),
        ],
    ),
    dict(
        key="pro_corporate",
        line="pro",
        price=None,
        period=None,
        max_ads=None,
        highlighted=False,
        action="quote",
        active=True,
        sort=40,
        name=_same("PRO CORPORATE"),
        features=[
            _l(
                "RR. HH. externo",
                "External HR",
                "RH externo",
                "RH externalisées",
                "Externe Personalabteilung",
                "Зовнішній HR",
                "Внешний HR",
            ),
            _l(
                "Desarrollo de negocio",
                "Business development",
                "Desenvolvimento de negócio",
                "Développement commercial",
                "Geschäftsentwicklung",
                "Розвиток бізнесу",
                "Развитие бизнеса",
            ),
            _l(
                "Condiciones personales",
                "Personal terms",
                "Condições personalizadas",
                "Conditions personnalisées",
                "Persönliche Konditionen",
                "Персональні умови",
                "Персональные условия",
            ),
        ],
    ),
]


def _promotion(
    key: str, price: int, days: int, effect: str, sort: int, name: dict, active: bool = True
) -> dict:
    return dict(
        key=key,
        kind="promotion",
        price=price,
        price_to=None,
        unit=None,
        days=days,
        effect=effect,
        active=active,
        sort=sort,
        name=name,
    )


def _highlight(days: int) -> dict[str, str]:
    return _l(
        f"Destacar {days} días",
        f"Highlight for {days} days",
        f"Destaque por {days} dias",
        f"Mise en avant {days} jours",
        f"{days} Tage hervorheben",
        f"Виділення на {days} днів",
        f"Выделение на {days} дней",
    )


def _service(
    key: str, price: int | None, price_to: int | None, unit: str | None, sort: int, name: dict
) -> dict:
    return dict(
        key=key,
        kind="service",
        price=price,
        price_to=price_to,
        unit=unit,
        days=0,
        effect=None,
        active=True,
        sort=sort,
        name=name,
    )


PRODUCTS = [
    _promotion("highlight_7", 499, 7, "highlight", 10, _highlight(7)),
    _promotion("highlight_15", 999, 15, "highlight", 20, _highlight(15)),
    _promotion("highlight_30", 1999, 30, "highlight", 30, _highlight(30)),
    _promotion(
        "top_7",
        999,
        7,
        "top",
        40,
        _l(
            "Posición prioritaria 7 días",
            "Priority position for 7 days",
            "Posição prioritária por 7 dias",
            "Position prioritaire 7 jours",
            "Top-Platzierung für 7 Tage",
            "Пріоритетна позиція на 7 днів",
            "Приоритетная позиция на 7 дней",
        ),
    ),
    _promotion(
        "company_top_30",
        1999,
        30,
        "company_top",
        50,
        _l(
            "Empresa destacada 30 días",
            "Featured company for 30 days",
            "Empresa em destaque por 30 dias",
            "Entreprise en vedette 30 jours",
            "Hervorgehobenes Unternehmen für 30 Tage",
            "Компанія вгорі каталогу на 30 днів",
            "Компания вверху каталога на 30 дней",
        ),
    ),
    _promotion(
        "bump",
        199,
        0,
        "bump",
        60,
        _l(
            "Subir el anuncio",
            "Bump the ad",
            "Subir o anúncio",
            "Remonter l'annonce",
            "Anzeige nach oben",
            "Підняти оголошення",
            "Поднять объявление",
        ),
        active=False,
    ),
    _service(
        "drivers_hire",
        50000,
        120000,
        "hire",
        110,
        _l(
            "Selección de conductores",
            "Driver recruitment",
            "Recrutamento de motoristas",
            "Recrutement de chauffeurs",
            "Fahrervermittlung",
            "Підбір водіїв",
            "Подбор водителей",
        ),
    ),
    _service(
        "staff_hire",
        40000,
        150000,
        "hire",
        120,
        _l(
            "Selección de personal",
            "Staff recruitment",
            "Recrutamento de pessoal",
            "Recrutement de personnel",
            "Personalvermittlung",
            "Підбір персоналу",
            "Подбор персонала",
        ),
    ),
    _service(
        "executive_hire",
        200000,
        None,
        "hire",
        130,
        _l(
            "Selección de directivos",
            "Executive search",
            "Recrutamento de executivos",
            "Recrutement de cadres",
            "Führungskräftesuche",
            "Підбір керівників",
            "Подбор руководителей",
        ),
    ),
    _service(
        "external_recruiting",
        60000,
        None,
        "month",
        140,
        _l(
            "Departamento de selección externo",
            "External recruitment department",
            "Departamento de recrutamento externo",
            "Service de recrutement externalisé",
            "Externe Recruiting-Abteilung",
            "Зовнішній відділ підбору",
            "Внешний отдел подбора",
        ),
    ),
    _service(
        "publication_management",
        9900,
        None,
        "month",
        150,
        _l(
            "Gestión de publicaciones",
            "Listing management",
            "Gestão de publicações",
            "Gestion des publications",
            "Verwaltung der Anzeigen",
            "Керування публікаціями",
            "Управление публикациями",
        ),
    ),
    _service(
        "client_acquisition",
        30000,
        None,
        "month",
        160,
        _l(
            "Captación de clientes",
            "Client acquisition",
            "Captação de clientes",
            "Acquisition de clients",
            "Kundengewinnung",
            "Залучення клієнтів",
            "Привлечение клиентов",
        ),
    ),
    _service(
        "partner_search",
        25000,
        None,
        "once",
        170,
        _l(
            "Búsqueda de socios",
            "Partner search",
            "Procura de parceiros",
            "Recherche de partenaires",
            "Partnersuche",
            "Пошук партнерів",
            "Поиск партнёров",
        ),
    ),
    _service(
        "ad_campaigns",
        25000,
        None,
        "once",
        180,
        _l(
            "Campañas publicitarias",
            "Advertising campaigns",
            "Campanhas publicitárias",
            "Campagnes publicitaires",
            "Werbekampagnen",
            "Рекламні кампанії",
            "Рекламные кампании",
        ),
    ),
    _service(
        "brand_management",
        35000,
        None,
        "month",
        190,
        _l(
            "Gestión de marca",
            "Brand management",
            "Gestão de marca",
            "Gestion de marque",
            "Markenmanagement",
            "Керування брендом",
            "Управление брендом",
        ),
    ),
    _service(
        "business_manager",
        49900,
        None,
        "month",
        200,
        _l(
            "Gestor de negocio personal",
            "Personal business manager",
            "Gestor de negócio pessoal",
            "Gestionnaire d'affaires dédié",
            "Persönlicher Business-Manager",
            "Персональний бізнес-менеджер",
            "Персональный бизнес-менеджер",
        ),
    ),
    _service(
        "business_expansion",
        None,
        None,
        None,
        210,
        _l(
            "Expansión del negocio",
            "Business expansion",
            "Expansão do negócio",
            "Développement de l'entreprise",
            "Geschäftsausbau",
            "Розширення бізнесу",
            "Расширение бизнеса",
        ),
    ),
    _service(
        "hr_management",
        None,
        None,
        None,
        220,
        _l(
            "Gestión integral de RR. HH.",
            "Full HR management",
            "Gestão integral de RH",
            "Gestion RH complète",
            "Umfassendes HR-Management",
            "Комплексне керування HR",
            "Комплексное управление HR",
        ),
    ),
]

COMMISSIONS = [
    dict(key="parts_sale", percent_min=500, percent_max=1000, fixed_from=None, enabled=False),
    dict(key="service_order", percent_min=500, percent_max=1000, fixed_from=None, enabled=False),
    dict(key="auction_done", percent_min=100, percent_max=300, fixed_from=None, enabled=False),
    dict(key="auction_listing", percent_min=None, percent_max=None, fixed_from=2999, enabled=False),
]


def upgrade() -> None:
    plans = op.create_table(
        "plans",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(30), nullable=False),
        sa.Column("line", sa.String(20), nullable=False),
        sa.Column("name", postgresql.JSONB(), nullable=False),
        sa.Column("price", sa.Integer()),
        sa.Column("period", sa.String(10)),
        sa.Column("max_ads", sa.Integer()),
        sa.Column("features", postgresql.JSONB(), server_default="[]", nullable=False),
        sa.Column("highlighted", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("action", sa.String(10), server_default="choose", nullable=False),
        sa.Column("active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default="0", nullable=False),
        *_timestamps(),
        sa.UniqueConstraint("key", name="uq_plans_key"),
        sa.CheckConstraint("line IN ('citobazar', 'pro')", name=op.f("ck_plans_line")),
        sa.CheckConstraint(
            "period IS NULL OR period IN ('month', 'year', 'once')", name=op.f("ck_plans_period")
        ),
        sa.CheckConstraint("action IN ('post', 'choose', 'request', 'quote')", name=op.f("ck_plans_action")),
        sa.CheckConstraint("price IS NULL OR price >= 0", name=op.f("ck_plans_price")),
        sa.CheckConstraint("max_ads IS NULL OR max_ads > 0", name=op.f("ck_plans_max_ads")),
    )
    products = op.create_table(
        "products",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(30), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("name", postgresql.JSONB(), nullable=False),
        sa.Column("price", sa.Integer()),
        sa.Column("price_to", sa.Integer()),
        sa.Column("unit", sa.String(10)),
        sa.Column("days", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("effect", sa.String(20)),
        sa.Column("active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("sort", sa.SmallInteger(), server_default="0", nullable=False),
        *_timestamps(),
        sa.UniqueConstraint("key", name="uq_products_key"),
        sa.CheckConstraint("kind IN ('promotion', 'service')", name=op.f("ck_products_kind")),
        sa.CheckConstraint(
            "unit IS NULL OR unit IN ('hire', 'month', 'once')", name=op.f("ck_products_unit")
        ),
        sa.CheckConstraint(
            "effect IS NULL OR effect IN ('bump', 'highlight', 'top', 'company_top')",
            name=op.f("ck_products_effect"),
        ),
        sa.CheckConstraint("price IS NULL OR price >= 0", name=op.f("ck_products_price")),
        sa.CheckConstraint(
            "price_to IS NULL OR price_to >= coalesce(price, 0)", name=op.f("ck_products_price_to")
        ),
        sa.CheckConstraint("days >= 0", name=op.f("ck_products_days")),
        sa.CheckConstraint(
            "kind <> 'promotion' OR (price IS NOT NULL AND effect IS NOT NULL)",
            name=op.f("ck_products_promotion"),
        ),
        sa.CheckConstraint(
            "effect IS NULL OR effect = 'bump' OR days >= 1", name=op.f("ck_products_lasting")
        ),
        sa.CheckConstraint("kind <> 'service' OR effect IS NULL", name=op.f("ck_products_service_effect")),
    )
    offers = op.create_table(
        "start_offers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("ends_on", sa.Date()),
        sa.Column("base_free", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("paid_promotion", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("active", sa.Boolean(), server_default="true", nullable=False),
        *_timestamps(),
        sa.CheckConstraint("ends_on IS NULL OR ends_on >= starts_on", name=op.f("ck_start_offers_dates")),
    )
    op.create_table(
        "promo_codes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(30), nullable=False),
        sa.Column("percent", sa.SmallInteger()),
        sa.Column("amount", sa.Integer()),
        sa.Column("products", postgresql.JSONB(), server_default="[]", nullable=False),
        sa.Column("starts_on", sa.Date()),
        sa.Column("ends_on", sa.Date()),
        sa.Column("max_uses", sa.Integer()),
        sa.Column("uses", sa.Integer(), server_default="0", nullable=False),
        sa.Column("active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("code", name="uq_promo_codes_code"),
        sa.CheckConstraint("(percent IS NULL) <> (amount IS NULL)", name=op.f("ck_promo_codes_one_discount")),
        sa.CheckConstraint(
            "percent IS NULL OR percent BETWEEN 1 AND 100", name=op.f("ck_promo_codes_percent")
        ),
        sa.CheckConstraint("amount IS NULL OR amount > 0", name=op.f("ck_promo_codes_amount")),
        sa.CheckConstraint("max_uses IS NULL OR max_uses > 0", name=op.f("ck_promo_codes_max_uses")),
        sa.CheckConstraint("uses >= 0", name=op.f("ck_promo_codes_uses")),
        sa.CheckConstraint("code = upper(code)", name=op.f("ck_promo_codes_upper")),
    )
    commissions = op.create_table(
        "commissions",
        sa.Column("key", sa.String(30), primary_key=True),
        sa.Column("percent_min", sa.Integer()),
        sa.Column("percent_max", sa.Integer()),
        sa.Column("fixed_from", sa.Integer()),
        sa.Column("enabled", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "key IN ('parts_sale', 'service_order', 'auction_done', 'auction_listing')",
            name=op.f("ck_commissions_key"),
        ),
        sa.CheckConstraint(
            "percent_min IS NULL OR percent_min BETWEEN 0 AND 10000", name=op.f("ck_commissions_percent_min")
        ),
        sa.CheckConstraint(
            "percent_max IS NULL OR percent_max >= coalesce(percent_min, 0)",
            name=op.f("ck_commissions_percent_max"),
        ),
        sa.CheckConstraint("fixed_from IS NULL OR fixed_from >= 0", name=op.f("ck_commissions_fixed_from")),
    )
    op.create_table(
        "subscriptions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE", name="fk_subscriptions_user_id_users"),
        ),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="CASCADE", name="fk_subscriptions_company_id_companies"),
        ),
        sa.Column(
            "plan_id",
            sa.Integer(),
            sa.ForeignKey("plans.id", ondelete="RESTRICT", name="fk_subscriptions_plan_id_plans"),
            nullable=False,
        ),
        sa.Column("price", sa.Integer()),
        sa.Column("period", sa.String(10)),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("ends_on", sa.Date(), nullable=False),
        sa.Column("status", sa.String(20), server_default="active", nullable=False),
        sa.Column("provider", sa.String(20), server_default="manual", nullable=False),
        sa.Column("note", sa.String(200)),
        sa.Column(
            "created_by",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL", name="fk_subscriptions_created_by_users"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("cancelled_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "(user_id IS NULL) <> (company_id IS NULL)", name=op.f("ck_subscriptions_one_owner")
        ),
        sa.CheckConstraint("status IN ('active', 'cancelled')", name=op.f("ck_subscriptions_status")),
        sa.CheckConstraint("ends_on >= starts_on", name=op.f("ck_subscriptions_dates")),
    )
    op.create_index("ix_subscriptions_user_id", "subscriptions", ["user_id"])
    op.create_index("ix_subscriptions_company_id", "subscriptions", ["company_id"])

    op.add_column(
        "orders",
        sa.Column(
            "promo_code_id",
            sa.Integer(),
            sa.ForeignKey("promo_codes.id", ondelete="SET NULL", name="fk_orders_promo_code_id_promo_codes"),
        ),
    )
    # what an order switches on, copied from the product when ordered; old orders get it from their key
    op.add_column("orders", sa.Column("effect", sa.String(20)))
    op.create_check_constraint(
        op.f("ck_orders_effect"),
        "orders",
        "effect IS NULL OR effect IN ('bump', 'highlight', 'top', 'company_top')",
    )
    op.execute(
        """
        UPDATE orders SET effect = CASE
            WHEN product = 'bump' THEN 'bump'
            WHEN product LIKE 'highlight\\_%' THEN 'highlight'
            WHEN product LIKE 'top\\_%' THEN 'top'
            WHEN product LIKE 'company\\_top\\_%' THEN 'company_top'
        END
        """
    )

    # the history of price changes: append-only, like the action journal
    op.create_table(
        "tariff_price_changes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("entity", sa.String(10), nullable=False),
        sa.Column("entity_id", sa.Integer(), nullable=False),
        sa.Column("field", sa.String(20), nullable=False),
        sa.Column("old_value", sa.String(30)),
        sa.Column("new_value", sa.String(30)),
        sa.Column("changed_by", sa.Integer()),
        sa.Column("changed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("entity IN ('plan', 'product')", name=op.f("ck_tariff_price_changes_entity")),
        sa.CheckConstraint(
            "field IN ('price', 'price_to', 'period', 'days', 'max_ads')",
            name=op.f("ck_tariff_price_changes_field"),
        ),
    )
    op.create_index(
        "ix_tariff_price_changes_entity", "tariff_price_changes", ["entity", "entity_id", "changed_at"]
    )
    op.execute(
        """
        CREATE FUNCTION tariff_price_changes_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'tariff_price_changes is append-only';
        END;
        $$
        """
    )
    op.execute(
        "CREATE TRIGGER tariff_price_changes_no_change BEFORE UPDATE OR DELETE ON tariff_price_changes "
        "FOR EACH ROW EXECUTE FUNCTION tariff_price_changes_append_only()"
    )
    op.execute(
        "CREATE TRIGGER tariff_price_changes_no_truncate BEFORE TRUNCATE ON tariff_price_changes "
        "FOR EACH STATEMENT EXECUTE FUNCTION tariff_price_changes_append_only()"
    )

    op.bulk_insert(plans, PLANS)
    op.bulk_insert(products, PRODUCTS)
    op.bulk_insert(
        offers,
        [
            dict(
                name="Старт CITOBAZAR",
                starts_on=date(2026, 12, 18),
                ends_on=date(2027, 3, 18),
                base_free=True,
                paid_promotion=True,
                active=True,
            )
        ],
    )
    op.bulk_insert(commissions, COMMISSIONS)


def downgrade() -> None:
    op.drop_table("tariff_price_changes")
    op.execute("DROP FUNCTION tariff_price_changes_append_only()")
    op.drop_constraint(op.f("ck_orders_effect"), "orders", type_="check")
    op.drop_column("orders", "effect")
    op.drop_column("orders", "promo_code_id")
    op.drop_index("ix_subscriptions_company_id", table_name="subscriptions")
    op.drop_index("ix_subscriptions_user_id", table_name="subscriptions")
    op.drop_table("subscriptions")
    op.drop_table("commissions")
    op.drop_table("promo_codes")
    op.drop_table("start_offers")
    op.drop_table("products")
    op.drop_table("plans")
