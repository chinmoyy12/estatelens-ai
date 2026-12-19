from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user, get_current_user_optional, get_inference_engine
from apps.api.app.models import CopilotConversationLog, User
from apps.api.app.schemas import CopilotChatRequest
from ml.copilot.agent import run_estate_copilot
from ml.inference.predictor import EstateLensInferenceEngine

router = APIRouter(prefix="/copilot", tags=["Estate Copilot"])


@router.post("/chat")
def copilot_chat(
    body: CopilotChatRequest,
    db: Session = Depends(get_db),
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    result = run_estate_copilot(
        question=body.question,
        db=db,
        engine=engine,
        user=current_user,
        prediction_id=body.prediction_id,
        city=body.city,
        locality=body.locality,
    )
    db.add(
        CopilotConversationLog(
            user_id=current_user.id if current_user else None,
            question=body.question,
            tools_called_json=json.dumps(result["tools_called"]),
            answer_markdown=result["answer_markdown"],
        )
    )
    db.commit()
    return result


@router.get("/history")
def copilot_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = db.scalars(
        select(CopilotConversationLog)
        .where(CopilotConversationLog.user_id == current_user.id)
        .order_by(desc(CopilotConversationLog.created_at))
        .limit(20)
    ).all()
    return {
        "items": [
            {
                "id": r.id,
                "question": r.question,
                "tools_called": json.loads(r.tools_called_json),
                "answer_markdown": r.answer_markdown,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }
