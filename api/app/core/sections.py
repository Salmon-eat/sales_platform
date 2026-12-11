"""The sections the board treats differently. Jobs: search, addresses, contact and the employer's
requests all ask here. Services: people pick a provider by reviews and by who can come at once. What a
section's search offers is decided by search.params.SectionRules."""

JOBS_SECTION = "empleo"
SERVICES_SECTION = "servicios-sec"


def is_jobs_section(section_key: str | None) -> bool:
    return section_key == JOBS_SECTION


def is_services_section(section_key: str | None) -> bool:
    return section_key == SERVICES_SECTION
