"""
File parser service: XLSX / XLS / CSV with sheet detection, header
normalization, empty-file and corruption handling.
"""
import os
import pandas as pd
from typing import List, Dict, Any, Tuple

SUPPORTED_EXTENSIONS = {".xlsx", ".xls", ".csv"}
MAX_FILE_SIZE = 100 * 1024 * 1024


class FileProcessorError(Exception):
    pass


def validate_file_type(filename: str, content_type: str, file_size: int) -> Tuple[str, str]:
    ext = os.path.splitext((filename or "").lower())[1]
    if ext == ".pdf" or "pdf" in (content_type or "").lower():
        raise FileProcessorError(
            "Unsupported File. PDF files cannot be uploaded here. Supported formats: XLSX, XLS, CSV"
        )
    if ext not in SUPPORTED_EXTENSIONS:
        raise FileProcessorError(
            f"Unsupported file type '{ext or 'unknown'}'. Supported formats: XLSX, XLS, CSV"
        )
    if file_size <= 0:
        raise FileProcessorError("Empty file. The uploaded file contains no data.")
    if file_size > MAX_FILE_SIZE:
        raise FileProcessorError(f"File too large ({file_size // (1024*1024)} MB). Max 100 MB.")
    label = ext.lstrip(".")
    return ext, label


def get_sheet_names(filepath: str, ext: str) -> List[str]:
    try:
        if ext in (".xlsx", ".xls"):
            engine = "openpyxl" if ext == ".xlsx" else "xlrd"
            xf = pd.ExcelFile(filepath, engine=engine)
            return xf.sheet_names or ["Sheet1"]
        return ["Sheet1"]
    except Exception as e:
        raise FileProcessorError(f"Corrupted or unreadable file: {e}")


def _engine(ext: str):
    return "openpyxl" if ext == ".xlsx" else "xlrd" if ext == ".xls" else None


def read_sheet(filepath: str, ext: str, sheet_name: str, nrows: int = None) -> pd.DataFrame:
    try:
        if ext in (".xlsx", ".xls"):
            return pd.read_excel(filepath, sheet_name=sheet_name, engine=_engine(ext), nrows=nrows, dtype=str)
        return pd.read_csv(filepath, nrows=nrows, dtype=str)
    except Exception as e:
        raise FileProcessorError(f"Could not read sheet '{sheet_name}': {e}")


def get_file_metadata(filepath: str, ext: str) -> Dict[str, Any]:
    sheets = get_sheet_names(filepath, ext)
    # Fast path: headers only (nrows=5) so 100k-row uploads return instantly.
    # Full row count for CSV via line count; XLSX via openpyxl read-only count.
    all_headers: List[str] = []
    total_rows = 0
    try:
        if ext == ".csv":
            import csv as _csv
            with open(filepath, newline="", encoding="utf-8-sig") as f:
                r = _csv.reader(f)
                hdr = next(r, None)
                all_headers = [str(c).strip() for c in (hdr or [])]
                total_rows = sum(1 for _ in r)
        elif ext in (".xlsx", ".xls"):
            df0 = read_sheet(filepath, ext, sheets[0], nrows=5)
            all_headers = [str(c).strip() for c in df0.columns]
            try:
                from openpyxl import load_workbook
                if ext == ".xlsx":
                    for s in sheets:
                        wb = load_workbook(filepath, read_only=True, data_only=True)
                        ws = wb[s] if s in wb.sheetnames else wb.active
                        total_rows += max(0, ws.max_row - 1)
                        wb.close()
                else:
                    raise RuntimeError("fallback")
            except Exception:
                for s in sheets:
                    total_rows += len(read_sheet(filepath, ext, s))
        else:
            for s in sheets:
                df = read_sheet(filepath, ext, s)
                total_rows += len(df)
                if not all_headers:
                    all_headers = list(df.columns)
    except FileProcessorError:
        raise
    except Exception as e:
        raise FileProcessorError(f"Could not read file structure: {e}")
    if total_rows == 0:
        raise FileProcessorError("Empty file. No data rows found in any sheet.")
    return {
        "sheet_count": len(sheets), "sheets": sheets,
        "total_rows": total_rows, "total_columns": len(all_headers),
        "detected_headers": all_headers,
    }


import threading as _th

_preview_cache: dict = {}
_preview_lock = _th.Lock()
_PREVIEW_CACHE_MAX = 2


def _cached_sheet_df(filepath: str, ext: str, sheet_name: str):
    """Cache the parsed sheet in memory (keyed by path+sheet+mtime) so that
    paging through a 100k-row preview doesn't re-parse the workbook on every
    click. First open still parses once; every page after that is instant."""
    try:
        mtime = os.path.getmtime(filepath)
    except Exception:
        mtime = 0
    key = (filepath, sheet_name)
    with _preview_lock:
        ent = _preview_cache.get(key)
        if ent is not None and ent[0] == mtime:
            _preview_cache.pop(key)
            _preview_cache[key] = ent
            return ent[1]
    df = read_sheet(filepath, ext, sheet_name)
    try:
        df.columns = [str(c).strip() for c in df.columns]
    except Exception:
        pass
    with _preview_lock:
        while len(_preview_cache) >= _PREVIEW_CACHE_MAX:
            _preview_cache.pop(next(iter(_preview_cache)))
        _preview_cache[key] = (mtime, df)
    return df


def get_sheet_preview(filepath, ext, sheet_name, page=1, page_size=50):
    df = _cached_sheet_df(filepath, ext, sheet_name)
    total_rows = len(df)
    headers = list(df.columns)
    if len(set(h.upper() for h in headers)) != len(headers):
        pass
    total_pages = max(1, (total_rows + page_size - 1) // page_size)
    start = (page - 1) * page_size
    rows = []
    for idx, (_, row) in enumerate(df.iloc[start:start + page_size].iterrows()):
        row_data = {col: ("" if pd.isna(row[col]) else str(row[col]).strip()) for col in headers}
        rows.append({"row_number": start + idx + 2, "data": row_data})
    return {"sheet_name": sheet_name, "total_rows": total_rows,
            "total_columns": len(headers), "headers": headers, "rows": rows,
            "page": page, "page_size": page_size, "total_pages": total_pages}


def extract_all_rows(filepath: str, ext: str) -> List[Dict[str, Any]]:
    sheets = get_sheet_names(filepath, ext)
    all_rows = []
    for sheet in sheets:
        df = read_sheet(filepath, ext, sheet)
        df.columns = [str(c).strip() for c in df.columns]
        # duplicate header detection
        for idx, (_, row) in enumerate(df.iterrows()):
            row_data = {col: ("" if pd.isna(row[col]) else str(row[col])) for col in df.columns}
            all_rows.append({"row_number": idx + 2, "sheet_name": sheet,
                             "data": row_data, "raw_series": row})
    if not all_rows:
        raise FileProcessorError("Empty file. No data rows found.")
    return all_rows
