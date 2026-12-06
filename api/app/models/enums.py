from enum import StrEnum


class UserRole(StrEnum):
    USER = "user"
    MODERATOR = "moderator"
    MANAGER = "manager"
    ADMIN = "admin"


# the team: everyone who can open the admin
TEAM_ROLES = (UserRole.MODERATOR, UserRole.MANAGER, UserRole.ADMIN)
# the team minus moderators: daily work with candidates, employers, money and content
STAFF_ROLES = (UserRole.MANAGER, UserRole.ADMIN)
