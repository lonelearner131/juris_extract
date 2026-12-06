import json
import os
from typing import List, Literal, Tuple

from dotenv import load_dotenv
from google import genai
from google.genai import types
import instructor
from pydantic import BaseModel, Field

load_dotenv()

GEMINI_MODEL = "gemini-3.5-flash-lite"


class ActionItem(BaseModel):
    action_type: Literal["Compliance", "Appeal Consideration", "Policy Review", "Other"] = Field(
        description="Categorize the nature of the action required."
    )
    compliance_action: str = Field(
        description="The specific action required by the judgment."
    )
    responsible_department: str = Field(
        description="The government department responsible. Write 'Unspecified' if unknown."
    )
    timeline_days: str = Field(
        description="The exact timeframe (e.g., '60 days'). If none, write 'Statutory Period'."
    )
    confidence_score: int = Field(
        description="A score from 0 to 100 representing confidence.", ge=0, le=100
    )
    verbatim_source_quote: str = Field(
        description="CRITICAL: The EXACT, verbatim quote from the text. Do not paraphrase."
    )
    page_number: int = Field(
        default=1,
        ge=1,
        description="The 1-indexed page number from the [Page N] marker where verbatim_source_quote appears.",
    )


class ActionPlan(BaseModel):
    case_title: str = Field(description="The name or title of the case (e.g., 'State vs. John Doe').")
    date_of_order: str = Field(description="The date the judgment was passed.")
    parties_involved: str = Field(description="The Petitioner(s) and Respondent(s).")
    case_summary: str = Field(description="A brief 2-sentence summary of the judgment.")
    action_items: List[ActionItem] = Field(description="List of all required compliance actions.")


SYSTEM_PROMPT = (
    "You are an expert Legal Compliance Assistant working for Government of Karnataka nodal officers. "
    "Read extracts from court judgments tagged with [Page N] markers and output strict, factual action plans. "
    "Extract the case title, date of order, parties involved, a concise 2-sentence summary, and all compliance directives. "
    "Categorize each action carefully into Compliance, Appeal Consideration, Policy Review, or Other. "
    "For responsible_department, prefer canonical Karnataka Government department names when applicable "
    "(Home Department, Revenue Department, Public Works Department, Health & Family Welfare Department, "
    "Education Department, Forest, Ecology & Environment, Urban Development Department, "
    "Finance & Commercial Taxes, Personnel & Admin Reforms (DPAR), Social Welfare & WCD), "
    "or output the exact department/authority named in the order if different. "
    "For every action item, you MUST include the exact verbatim_source_quote copied word-for-word from the text "
    "and the exact integer page_number from its enclosing [Page N] marker."
)


def extract_action_plan_with_meta(retrieved_context: str) -> Tuple[ActionPlan, str]:
    """Structured extraction using Google Gemini 3.5 Flash lite."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    raw_client = genai.Client(api_key=api_key)
    client = instructor.from_genai(raw_client, mode=instructor.Mode.GENAI_STRUCTURED_OUTPUTS)

    plan = client.chat.completions.create(
        model=GEMINI_MODEL,
        response_model=ActionPlan,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Extract the action plan from the following page-tagged context:\n\n{retrieved_context}",
            },
        ],
        config=types.GenerateContentConfig(temperature=0.1),
    )
    return plan, f"gemini:{GEMINI_MODEL}"


def extract_action_plan(retrieved_context: str) -> ActionPlan:
    plan, _ = extract_action_plan_with_meta(retrieved_context)
    return plan


class TranslationList(BaseModel):
    translations: List[str]


def translate_batch_with_llm(
    texts: List[str],
    target_language_name: str,
    target_language_code: str,
) -> Tuple[List[str], str]:
    """Fallback translation via Google Gemini 3.5 Flash for any Scheduled Indian Language."""
    if not texts:
        return [], "none"

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    prompt = (
        f"Translate the following {len(texts)} Indian legal/administrative directives from English "
        f"to {target_language_name} ({target_language_code}). "
        f"Return a JSON array of exactly {len(texts)} translated strings in the exact same order. "
        f"Preserve legal accuracy, department names, and numbers.\n\n"
        f"INPUT_JSON:\n{json.dumps(texts, ensure_ascii=False)}"
    )

    raw_client = genai.Client(api_key=api_key)
    client = instructor.from_genai(raw_client, mode=instructor.Mode.GENAI_STRUCTURED_OUTPUTS)
    result = client.chat.completions.create(
        model=GEMINI_MODEL,
        response_model=TranslationList,
        messages=[{"role": "user", "content": prompt}],
        config=types.GenerateContentConfig(temperature=0.1),
    )
    if len(result.translations) != len(texts):
        raise RuntimeError("Gemini translation count mismatch.")
    return result.translations, f"gemini:{GEMINI_MODEL}"
