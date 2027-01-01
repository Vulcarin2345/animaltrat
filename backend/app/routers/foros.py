from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import ForumReply, ForumThread, User
from ..schemas import ReplyIn, ThreadIn
from ..security import current_user, limited_user
from .muro import author, can_delete, visible

router = APIRouter(prefix="/api/forum", tags=["foros"])


def thread_out(db: Session, t: ForumThread) -> dict:
    replies = db.scalar(select(func.count(ForumReply.id))
                        .where(ForumReply.thread_id == t.id, ForumReply.status == "visible"))
    return {"id": t.id, "title": t.title, "body": t.body, "category": t.category, "author": author(t.author),
            "reply_count": replies, "created_at": t.created_at}


def reply_out(r: ForumReply) -> dict:
    return {"id": r.id, "body": r.body, "author": author(r.author), "created_at": r.created_at}


@router.get("/threads")
def list_threads(category: str = Query("", max_length=60), page: int = Query(1, ge=1, le=10_000),
                 db: Session = Depends(get_db)):
    stmt = select(ForumThread).where(ForumThread.status == "visible")
    if category:
        stmt = stmt.where(ForumThread.category == category)
    rows = db.scalars(stmt.order_by(ForumThread.id.desc()).offset((page - 1) * 20).limit(20))
    return [thread_out(db, t) for t in rows]


@router.post("/threads", status_code=201)
def create_thread(data: ThreadIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    thread = ForumThread(author_id=user.id, **data.model_dump())
    db.add(thread)
    db.commit()
    return thread_out(db, thread)


@router.get("/threads/{thread_id}")
def get_thread(thread_id: int, db: Session = Depends(get_db)):
    thread = visible(db, ForumThread, thread_id)
    rows = db.scalars(select(ForumReply).where(ForumReply.thread_id == thread_id, ForumReply.status == "visible")
                      .order_by(ForumReply.id).limit(500))
    return {**thread_out(db, thread), "replies": [reply_out(r) for r in rows]}


@router.post("/threads/{thread_id}/replies", status_code=201)
def create_reply(thread_id: int, data: ReplyIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    visible(db, ForumThread, thread_id)
    reply = ForumReply(thread_id=thread_id, author_id=user.id, body=data.body)
    db.add(reply)
    db.commit()
    return reply_out(reply)


@router.delete("/threads/{thread_id}", status_code=204)
def delete_thread(thread_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    thread = visible(db, ForumThread, thread_id)
    if not can_delete(user, thread.author_id):
        raise HTTPException(403, "No tienes permiso")
    db.delete(thread)
    db.commit()


@router.delete("/replies/{reply_id}", status_code=204)
def delete_reply(reply_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    reply = visible(db, ForumReply, reply_id)
    if not can_delete(user, reply.author_id):
        raise HTTPException(403, "No tienes permiso")
    db.delete(reply)
    db.commit()
