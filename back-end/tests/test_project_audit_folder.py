import pytest

from app.modules.projects.service import ProjectService


@pytest.mark.parametrize(
    "path",
    [
        r"\\dfs.petrobras.biz\cientifico",
        r"\\dfs.petrobras.biz\cientifico\cenpes\gp",
        r"//dfs.petrobras.biz/cientifico/cenpes/gp",
        r"\\DFS.PETROBRAS.BIZ\CIENTIFICO\cenpes\gp" + "\\",
    ],
)
def test_parent_folder_is_allowed_under_audit_folder(path: str) -> None:
    service = ProjectService(repository=None, audit_folder=r"\\dfs.petrobras.biz\cientifico")

    service._validate_parent_folder(path)


@pytest.mark.parametrize(
    "path",
    [
        r"\\dfs.petrobras.biz\watcher\ccti",
        r"\\dfs.petrobras.biz\cientifico2\gp",
        r"C:\\cientifico\gp",
        "",
    ],
)
def test_parent_folder_outside_audit_folder_is_rejected(path: str) -> None:
    service = ProjectService(repository=None, audit_folder=r"\\dfs.petrobras.biz\cientifico")

    with pytest.raises(ValueError, match="AUDIT_FOLDER"):
        service._validate_parent_folder(path)


@pytest.mark.parametrize(
    "path",
    [
        r"\\dfs.petrobras.biz\cientifico\cenpes\gp",
        r"\\dfs.petrobras.biz\cenpes\ccti",
    ],
)
def test_parent_folder_is_allowed_under_any_configured_audit_folder(path: str) -> None:
    service = ProjectService(
        repository=None,
        audit_folder=r"\\dfs.petrobras.biz\cientifico, \\dfs.petrobras.biz\cenpes",
    )

    service._validate_parent_folder(path)


def test_parent_folder_outside_all_configured_audit_folders_is_rejected() -> None:
    service = ProjectService(
        repository=None,
        audit_folder=r"\\dfs.petrobras.biz\cientifico;\\dfs.petrobras.biz\cenpes",
    )

    with pytest.raises(ValueError, match="AUDIT_FOLDER"):
        service._validate_parent_folder(r"\\dfs.petrobras.biz\watcher\ccti")


def test_empty_audit_folder_disables_parent_folder_validation() -> None:
    service = ProjectService(repository=None)

    service._validate_parent_folder(r"\\dfs.petrobras.biz\watcher\ccti")
