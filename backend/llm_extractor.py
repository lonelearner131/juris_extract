import json
import os
from typing import List, Literal, Optional, Tuple

from dotenv import load_dotenv
from google import genai
from google.genai import types
import instructor
from pydantic import BaseModel, Field

load_dotenv()

DEFAULT_GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash")
DEFAULT_GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
GEMINI_CANDIDATE_MODELS = [
    m
    for m in dict.fromkeys(
        [
            DEFAULT_GEMINI_MODEL,
            "gemini-3.5-flash",
            "gemini-3.5-flash-lite",
            "gemini-3.7-flash",
            "gemini-3.8-flash",
            "gemini-flash-latest",
        ]
    )
    if m
]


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
    "You are an expert Indian Legal AI Assistant working for government nodal officers. "
    "Read extracts from court judgments tagged with [Page N] markers and output strict, factual action plans. "
    "Extract the case title, date of order, parties involved, a concise 2-sentence summary, and all compliance directives. "
    "Categorize each action carefully into Compliance, Appeal Consideration, Policy Review, or Other. "
    "For every action item, you MUST include the exact verbatim_source_quote copied word-for-word from the text "
    "and the exact integer page_number from its enclosing [Page N] marker."
)


def _extract_with_gemini(retrieved_context: str) -> Tuple[ActionPlan, str]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    raw_client = genai.Client(api_key=api_key)
    client = instructor.from_genai(raw_client, mode=instructor.Mode.GENAI_STRUCTURED_OUTPUTS)

    errors: List[str] = []
    for model_name in GEMINI_CANDIDATE_MODELS:
        try:
            plan = client.chat.completions.create(
                model=model_name,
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
            return plan, f"gemini:{model_name}"
        except Exception as exc:
            errors.append(f"{model_name}: {exc}")

    raise RuntimeError(f"Gemini extraction failed: {' | '.join(errors)}")


def _extract_with_groq(retrieved_context: str) -> Tuple[ActionPlan, str]:
    groq_key = os.getenv("GROQ_API_KEY")
    if not groq_key:
        raise RuntimeError("GROQ_API_KEY is not configured.")

    from groq import Groq

    client = instructor.from_groq(Groq(api_key=groq_key), mode=instructor.Mode.JSON)
    plan = client.chat.completions.create(
        model=DEFAULT_GROQ_MODEL,
        response_model=ActionPlan,
        temperature=0.1,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Extract the action plan from the following page-tagged context:\n\n{retrieved_context}",
            },
        ],
    )
    return plan, f"groq:{DEFAULT_GROQ_MODEL}"


def extract_action_plan_with_meta(retrieved_context: str) -> Tuple[ActionPlan, str]:
    """
    Primary extraction via Google Gemini structured outputs.
    Falls back to Groq only when ENABLE_GROQ_FALLBACK=true and GROQ_API_KEY is set.
    """
    try:
        return _extract_with_gemini(retrieved_context)
    except Exception as gemini_err:
        if os.getenv("ENABLE_GROQ_FALLBACK", "").lower() == "true" and os.getenv("GROQ_API_KEY"):
            print(f"Gemini failed ({gemini_err}); falling back to Groq...")
            return _extract_with_groq(retrieved_context)
        raise gemini_err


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
    """
    Fallback translation via Gemini (or Groq if Gemini fails) for any Scheduled Indian Language.
    """
    if not texts:
        return [], "none"

    prompt = (
        f"Translate the following {len(texts)} Indian legal/administrative directives from English "
        f"to {target_language_name} ({target_language_code}). "
        f"Return a JSON array of exactly {len(texts)} translated strings in the exact same order. "
        f"Preserve legal accuracy, department names, and numbers.\n\n"
        f"INPUT_JSON:\n{json.dumps(texts, ensure_ascii=False)}"
    )

    api_key = os.getenv("GEMINI_API_KEY")
    if api_key:
        raw_client = genai.Client(api_key=api_key)
        client = instructor.from_genai(raw_client, mode=instructor.Mode.GENAI_STRUCTURED_OUTPUTS)
        for model_name in GEMINI_CANDIDATE_MODELS:
            try:
                result = client.chat.completions.create(
                    model=model_name,
                    response_model=TranslationList,
                    messages=[{"role": "user", "content": prompt}],
                    config=types.GenerateContentConfig(temperature=0.1),
                )
                if len(result.translations) == len(texts):
                    return result.translations, f"gemini:{model_name}"
            except Exception as exc:
                print(f"Gemini translation fallback error ({model_name}): {exc}")

    groq_key = os.getenv("GROQ_API_KEY")
    if os.getenv("ENABLE_GROQ_FALLBACK", "").lower() == "true" and groq_key:
        from groq import Groq

        client = instructor.from_groq(Groq(api_key=groq_key), mode=instructor.Mode.JSON)
        result = client.chat.completions.create(
            model=DEFAULT_GROQ_MODEL,
            response_model=TranslationList,
            temperature=0.1,
            messages=[{"role": "user", "content": prompt}],
        )
        if len(result.translations) == len(texts):
            return result.translations, f"groq:{DEFAULT_GROQ_MODEL}"

    raise RuntimeError("No LLM translation provider succeeded.")
