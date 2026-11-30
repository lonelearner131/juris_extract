import io
import os
from typing import Any, Dict, List, Tuple

import fitz  # PyMuPDF
import pytesseract
from PIL import Image

# Only set the Windows Tesseract path when running on Windows;
# Linux servers (Render, Railway, Docker) find `tesseract` in PATH automatically.
if os.name == "nt":
    default_win_tesseract = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    if os.path.exists(default_win_tesseract):
        pytesseract.pytesseract.tesseract_cmd = default_win_tesseract


def extract_pages_from_pdf(pdf_path: str) -> Tuple[List[Dict[str, Any]], bool]:
    """
    Extracts text page-by-page using PyMuPDF.
    For pages without sufficient digital text (scanned PDFs), falls back to Tesseract OCR.
    Returns (pages, ocr_used) where each page dict has page_number (1-indexed), text, and ocr_used.
    """
    pages: List[Dict[str, Any]] = []
    any_ocr_used = False

    with fitz.open(pdf_path) as doc:
        digital_pages = []
        total_digital_chars = 0

        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text") or ""
            total_digital_chars += len(text.strip())
            digital_pages.append((idx, page, text))

        # Check overall digital density and per-page scanned pages
        force_full_ocr = total_digital_chars <= 50

        for idx, page, digital_text in digital_pages:
            cleaned = digital_text.strip()
            if not force_full_ocr and len(cleaned) >= 30:
                pages.append({
                    "page_number": idx,
                    "text": cleaned,
                    "ocr_used": False,
                })
                continue

            # Attempt Tesseract OCR at 2x resolution
            try:
                pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                ocr_text = (pytesseract.image_to_string(img) or "").strip()
                any_ocr_used = True
                pages.append({
                    "page_number": idx,
                    "text": ocr_text if ocr_text else cleaned,
                    "ocr_used": True,
                })
            except Exception as exc:
                print(f"OCR fallback failed on page {idx}: {exc}")
                pages.append({
                    "page_number": idx,
                    "text": cleaned,
                    "ocr_used": False,
                })

    return pages, any_ocr_used


def extract_text_from_pdf(pdf_path: str) -> str:
    """Backward-compatible wrapper returning combined page-delimited text."""
    pages, _ = extract_pages_from_pdf(pdf_path)
    return "\n\n".join(
        f"[Page {p['page_number']}]\n{p['text']}" for p in pages if p["text"]
    )


def chunk_pages(
    pages: List[Dict[str, Any]],
    chunk_size_words: int = 200,
    overlap_words: int = 30,
) -> List[Dict[str, Any]]:
    """
    Splits each page's text into overlapping word chunks while preserving exact page_number
    and sequential chunk_index metadata for ChromaDB.
    """
    chunks: List[Dict[str, Any]] = []
    step = max(1, chunk_size_words - overlap_words)
    chunk_index = 0

    for page in pages:
        page_num = int(page["page_number"])
        words = (page.get("text") or "").split()
        if not words:
            continue

        for i in range(0, len(words), step):
            slice_words = words[i : i + chunk_size_words]
            if not slice_words:
                continue
            chunks.append({
                "text": " ".join(slice_words),
                "page_number": page_num,
                "chunk_index": chunk_index,
            })
            chunk_index += 1
            if i + chunk_size_words >= len(words):
                break

    return chunks


def chunk_text(
    text: str,
    chunk_size_words: int = 200,
    overlap_words: int = 30,
) -> List[Dict[str, Any]]:
    """Backward-compatible helper returning page-1 tagged chunks from raw text."""
    return chunk_pages(
        [{"page_number": 1, "text": text}],
        chunk_size_words=chunk_size_words,
        overlap_words=overlap_words,
    )
