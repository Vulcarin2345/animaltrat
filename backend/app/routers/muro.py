"""Muro: publicaciones, comentarios, reacciones y reportes."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Comment, ForumReply, ForumThread, Listing, Media, Post, Reaction, Report, User
from ..schemas import CommentIn, PostIn, ReactionIn, ReportIn
from ..security import ROLE_RANK, current_user, limited_user

router = APIRouter(prefix="/api", tags=["muro"])


def author(user: User) -> dict:
    return {"id": user.id, "display_name": user.display_name or "Usuario", "avatar_media_id": user.avatar_media_id}


def can_delete(user: User, owner_id: int) -> bool:
    return user.id == owner_id or ROLE_RANK[user.role] >= ROLE_RANK["moderator"]


def visible(db: Session, model, item_id: int):
    item = db.get(model, item_id)
    if not item or item.status != "visible":
        raise HTTPException(404, "No encontrado")
    return item


def post_out(db: Session, p: Post) -> dict:
    counts = dict(db.execute(select(Reaction.kind, func.count()).where(Reaction.post_id == p.id)
                             .group_by(Reaction.kind)).all())
    comments = db.scalar(select(func.count(Comment.id)).where(Comment.post_id == p.id, Comment.status == "visible"))
    return {"id": p.id, "body": p.body, "media_id": p.media_id, "author": author(p.author),
            "reactions": counts, "comment_count": comments, "created_at": p.created_at}


@router.get("/posts")
def list_posts(page: int = Query(1, ge=1, le=10_000), db: Session = Depends(get_db)):
    rows = db.scalars(select(Post).where(Post.status == "visible").order_by(Post.id.desc())
                      .offset((page - 1) * 20).limit(20))
    return [post_out(db, p) for p in rows]


@router.post("/posts", status_code=201)
def create_post(data: PostIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    if data.media_id:
        media = db.get(Media, data.media_id)
        if not media or media.owner_id != user.id or media.status != "listo":
            raise HTTPException(422, "El archivo no está listo")
    post = Post(author_id=user.id, body=data.body, media_id=data.media_id)
    db.add(post)
    db.commit()
    return post_out(db, post)


@router.delete("/posts/{post_id}", status_code=204)
def delete_post(post_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    post = visible(db, Post, post_id)
    if not can_delete(user, post.author_id):
        raise HTTPException(403, "No tienes permiso")
    db.delete(post)
    db.commit()


@router.get("/posts/{post_id}/comments")
def list_comments(post_id: int, db: Session = Depends(get_db)):
    visible(db, Post, post_id)
    rows = db.scalars(select(Comment).where(Comment.post_id == post_id, Comment.status == "visible")
                      .order_by(Comment.id).limit(200))
    return [{"id": c.id, "body": c.body, "author": author(c.author), "created_at": c.created_at} for c in rows]


@router.post("/posts/{post_id}/comments", status_code=201)
def create_comment(post_id: int, data: CommentIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    visible(db, Post, post_id)
    comment = Comment(post_id=post_id, author_id=user.id, body=data.body)
    db.add(comment)
    db.commit()
    return {"id": comment.id, "body": comment.body, "author": author(user), "created_at": comment.created_at}


@router.delete("/comments/{comment_id}", status_code=204)
def delete_comment(comment_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    comment = visible(db, Comment, comment_id)
    if not can_delete(user, comment.author_id):
        raise HTTPException(403, "No tienes permiso")
    db.delete(comment)
    db.commit()


@router.put("/posts/{post_id}/reaction")
def react(post_id: int, data: ReactionIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    post = visible(db, Post, post_id)
    row = db.scalar(select(Reaction).where(Reaction.user_id == user.id, Reaction.post_id == post_id))
    if row:
        row.kind = data.kind
    else:
        db.add(Reaction(user_id=user.id, post_id=post_id, kind=data.kind))
    db.commit()
    return post_out(db, post)


@router.delete("/posts/{post_id}/reaction", status_code=204)
def unreact(post_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(Reaction).where(Reaction.user_id == user.id, Reaction.post_id == post_id))
    if row:
        db.delete(row)
        db.commit()


REPORTABLE = {"post": Post, "comment": Comment, "thread": ForumThread, "reply": ForumReply}


@router.post("/reports", status_code=201, tags=["reportes"])
def create_report(data: ReportIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    if data.target_type == "listing":
        target_id = db.scalar(select(Listing.id).where(Listing.code == data.target.upper()))
    else:
        target = db.get(REPORTABLE[data.target_type], int(data.target)) if data.target.isdecimal() and len(data.target) < 15 else None
        target_id = target.id if target else None
    if target_id is None:
        raise HTTPException(404, "El contenido reportado no existe")
    report = Report(reporter_id=user.id, target_type=data.target_type, target_id=target_id,
                    reason=data.reason, detail=data.detail)
    db.add(report)
    db.commit()
    return {"id": report.id, "status": report.status}
