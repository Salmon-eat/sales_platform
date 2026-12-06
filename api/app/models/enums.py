from enum import StrEnum


class UserRole(StrEnum):
    USER = "user"
    MANAGER = "manager"
    ADMIN = "admin"


# the team: everyone who can open the admin
STAFF_ROLES = (UserRole.MANAGER, UserRole.ADMIN)
