import os
from typing import Any, Dict, List, Tuple, Union

import chromadb
from chromadb.utils import embedding_functions

CHROMA_DB_PATH = os.getenv("CHROMA_DB_PATH", "./vector_db")
chroma_client = chromadb.PersistentClient(path=CHROMA_DB_PATH)
sentence_transformer_ef = embedding_functions.DefaultEmbeddingFunction()

TARGETED_LEGAL_QUERIES = [
    "Directives, orders, respondent shall, compliance, hereby directed",
    "Timeline, within days, limitation period, appeal, deadline",
    "Nodal officer, responsible department, authority, committee",
]


def build_vector_store(
    chunks: List[Union[Dict[str, Any], str]],
    collection_name: str = "judgments",
):
    """
    Embeds page-tagged chunks locally via MiniLM and stores them in ChromaDB
    with {"page_number": int, "chunk_index": int} metadata.
    """
    collection = chroma_client.get_or_create_collection(
        name=collection_name,
        embedding_function=sentence_transformer_ef,
    )

    if not chunks:
        return collection

    documents: List[str] = []
    metadatas: List[Dict[str, int]] = []
    ids: List[str] = []

    for idx, chunk in enumerate(chunks):
        if isinstance(chunk, str):
            text = chunk
            page_num = 1
            chunk_idx = idx
        else:
            text = chunk["text"]
            page_num = int(chunk.get("page_number", 1))
            chunk_idx = int(chunk.get("chunk_index", idx))

        documents.append(text)
        metadatas.append({"page_number": page_num, "chunk_index": chunk_idx})
        ids.append(f"chunk_{chunk_idx}")

    collection.upsert(
        documents=documents,
        metadatas=metadatas,
        ids=ids,
    )
    return collection


def multi_query_search(collection, top_k: int = 3) -> Tuple[str, int]:
    """
    Runs 3 targeted semantic queries against ChromaDB, deduplicates retrieved chunks,
    preserves page references, and returns (formatted_context, unique_chunk_count).
    """
    total_count = collection.count()
    if total_count == 0:
        return "", 0

    n_results = min(top_k, total_count)
    deduped: Dict[Tuple[int, int], str] = {}

    # Always include chunk_0 (judgment header) if available so title/date/parties are present
    try:
        header = collection.get(ids=["chunk_0"], include=["documents", "metadatas"])
        if header and header.get("documents"):
            doc0 = header["documents"][0]
            meta0 = (header.get("metadatas") or [{}])[0] or {}
            deduped[(int(meta0.get("page_number", 1)), int(meta0.get("chunk_index", 0)))] = doc0
    except Exception:
        pass

    for query in TARGETED_LEGAL_QUERIES:
        results = collection.query(
            query_texts=[query],
            n_results=n_results,
            include=["documents", "metadatas"],
        )
        docs = (results.get("documents") or [[]])[0]
        metas = (results.get("metadatas") or [[]])[0]

        for idx, doc in enumerate(docs):
            meta = metas[idx] if idx < len(metas) and metas[idx] else {}
            page_num = int(meta.get("page_number", 1))
            chunk_idx = int(meta.get("chunk_index", idx))
            deduped[(page_num, chunk_idx)] = doc

    ordered_keys = sorted(deduped.keys())
    context_blocks = [
        f"[Page {page_num}]\n{deduped[(page_num, chunk_idx)]}"
        for page_num, chunk_idx in ordered_keys
    ]

    mega_context = "\n\n...[CONTINUED]...\n\n".join(context_blocks)
    return mega_context, len(ordered_keys)
