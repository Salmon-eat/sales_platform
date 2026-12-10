"""The one section the board treats differently: jobs. Search, addresses, contact and the employer's
requests all ask here; what a section's search offers is decided by search.params.SectionRules."""

JOBS_SECTION = "empleo"


def is_jobs_section(section_key: str | None) -> bool:
    return section_key == JOBS_SECTION
