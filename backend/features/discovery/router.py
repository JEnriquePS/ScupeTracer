import logging

from fastapi import APIRouter

from features.discovery.models import BrowserScanRequest, ScanRequest, ScanResponse
from features.discovery.service import FileSystemScanner, MetadataExtractor

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/discovery", tags=["discovery"])

_scanner = FileSystemScanner()
_extractor = MetadataExtractor()


@router.post("/scan", response_model=ScanResponse)
async def scan_project(request: ScanRequest) -> ScanResponse:
    """
    Scan a local directory and extract architectural metadata.

    Security: The path is validated to prevent directory traversal attacks.
    Privacy: No file contents are returned, only structural metadata.
    """
    logger.info("Scanning project at path: %s", request.path)

    file_tree = _scanner.scan(request.path)
    skeleton = _extractor.extract(file_tree)

    logger.info(
        "InitialProjectScanned: project=%s files=%d tech=%s",
        skeleton.project_name,
        file_tree.total_files,
        skeleton.tech_stack,
    )

    return ScanResponse(file_tree=file_tree, skeleton=skeleton)


@router.post("/scan-browser", response_model=ScanResponse)
async def scan_from_browser(request: BrowserScanRequest) -> ScanResponse:
    """
    Scan a project using files sent from the browser (File System Access API).
    Used when the user selects a folder via the native OS folder picker.
    No server-side filesystem access required.
    """
    logger.info("BrowserScan: root=%s files=%d", request.root_name, len(request.files))

    file_tree, skeleton = _extractor.extract_from_browser_files(request.files, request.root_name)

    logger.info(
        "InitialProjectScanned (browser): project=%s files=%d tech=%s",
        skeleton.project_name,
        file_tree.total_files,
        skeleton.tech_stack,
    )

    return ScanResponse(file_tree=file_tree, skeleton=skeleton)
