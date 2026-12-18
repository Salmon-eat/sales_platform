from fastapi import APIRouter, Depends

from app.api.deps import require_staff, require_team
from app.api.routes import (
    account,
    admin,
    admin_analytics,
    admin_audit,
    admin_campaigns,
    admin_companies,
    admin_content,
    admin_emails,
    admin_letters,
    admin_listings,
    admin_moderation,
    admin_orders,
    admin_other_professions,
    admin_people,
    admin_reports,
    admin_reviews,
    admin_service_requests,
    admin_stop_words,
    admin_synonyms,
    admin_tariffs,
    admin_users,
    analytics,
    applications,
    auth,
    companies,
    contacts,
    health,
    home,
    listings,
    locations,
    my,
    newsletter,
    pages,
    payments,
    posts,
    reports,
    sellers,
    service_requests,
    taxonomy,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(home.router)
api_router.include_router(taxonomy.router)
api_router.include_router(locations.router)
api_router.include_router(listings.router)
api_router.include_router(pages.router)
api_router.include_router(service_requests.router)
api_router.include_router(newsletter.router)
api_router.include_router(applications.router)
api_router.include_router(applications.chat_router)
api_router.include_router(applications.agency_request_router)
api_router.include_router(auth.router)
api_router.include_router(account.router)
api_router.include_router(my.router)
api_router.include_router(contacts.router)
api_router.include_router(reports.router)
api_router.include_router(sellers.router)
api_router.include_router(companies.router)
api_router.include_router(payments.router)
api_router.include_router(posts.router)
api_router.include_router(analytics.router)

# /admin/*: staff only at the router level as well, so a new endpoint without its own check is still
# closed; admin-only endpoints add require_admin on top (admin spec §1, §9).
# Moderators get in only through the team router: moderation, reports and reviews.
team_router = APIRouter(dependencies=[Depends(require_team)])
team_router.include_router(admin_moderation.router)
team_router.include_router(admin_reports.router)
team_router.include_router(admin_reviews.router)
api_router.include_router(team_router)

admin_router = APIRouter(dependencies=[Depends(require_staff)])
admin_router.include_router(admin.router)
admin_router.include_router(admin_listings.router)
admin_router.include_router(admin_companies.router)
admin_router.include_router(admin_service_requests.router)
admin_router.include_router(admin_service_requests.directions_router)
admin_router.include_router(admin_audit.router)
admin_router.include_router(admin_orders.router)
admin_router.include_router(admin_tariffs.router)
admin_router.include_router(posts.admin_router)
admin_router.include_router(admin_analytics.router)
admin_router.include_router(admin_users.router)
admin_router.include_router(admin_people.router)
admin_router.include_router(admin_synonyms.router)
admin_router.include_router(admin_stop_words.router)
admin_router.include_router(admin_other_professions.router)
admin_router.include_router(admin_content.router)
admin_router.include_router(admin_letters.router)
admin_router.include_router(admin_emails.router)
admin_router.include_router(admin_campaigns.router)
api_router.include_router(admin_router)
