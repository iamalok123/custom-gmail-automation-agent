from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.api.deps import get_container, get_current_user
from app.container import AppContainer
from app.domain.models import EmailTemplate, User
from app.services.template_engine import extract_variables, sanitize_html

router = APIRouter(prefix="/api/v1/templates", tags=["templates"])


class CreateTemplateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    subject_template: str = Field(min_length=1, max_length=300)
    body_html: str = ""
    body_text: str = ""


@router.get("", response_model=list[EmailTemplate])
async def list_templates(
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> list[EmailTemplate]:
    """List saved email templates for the current user."""
    return await container.template_repo.list_by_user(user.id)


@router.post("", response_model=EmailTemplate, status_code=status.HTTP_201_CREATED)
async def create_template(
    body: CreateTemplateRequest,
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> EmailTemplate:
    """Save a reusable email template."""
    safe_html = sanitize_html(body.body_html) if body.body_html else ""
    variables = extract_variables(f"{body.subject_template}\n{safe_html}\n{body.body_text}")
    template = EmailTemplate(
        id=str(uuid4()),
        user_id=user.id,
        name=body.name.strip(),
        subject_template=body.subject_template.strip(),
        body_html=safe_html,
        body_text=body.body_text,
        detected_variables=variables,
    )
    return await container.template_repo.create(template)


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_template(
    template_id: str,
    user: User = Depends(get_current_user),
    container: AppContainer = Depends(get_container),
) -> None:
    """Delete a saved template."""
    deleted = await container.template_repo.delete(template_id, user.id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")
