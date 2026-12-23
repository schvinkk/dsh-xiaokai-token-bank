"""限流：每 Key 每分钟请求数 + 每用户并发数。基于进程内内存，单实例够用。

并发计数在单事件循环内是原子的，release 做成同步方法，
这样流式生成器的 finally（GeneratorExit 期间不能 await）也能安全释放。
"""

import asyncio
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import HTTPException


class RateLimiter:
    def __init__(self, per_min: int = 0, max_concurrent: int = 0):
        self.per_min = per_min
        self.max_concurrent = max_concurrent
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._concurrency: Dict[int, int] = defaultdict(int)
        self._lock = asyncio.Lock()

    async def check(self, key_id: int, scope: str) -> None:
        """每分钟请求数限流。超限抛 HTTPException。scope 用于把不同 Key 分开计数。"""
        if self.per_min <= 0:
            return
        now = time.monotonic()
        async with self._lock:
            q = self._hits[scope]
            while q and now - q[0] > 60.0:
                q.popleft()
            if len(q) >= self.per_min:
                retry_after = int(60.0 - (now - q[0])) + 1
                raise HTTPException(
                    status_code=429,
                    detail=f"请求过于频繁，请 {retry_after} 秒后再试",
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)

    async def acquire(self, user_id: int) -> None:
        """并发名额：超过上限抛 429。"""
        if self.max_concurrent <= 0:
            return
        async with self._lock:
            if self._concurrency[user_id] >= self.max_concurrent:
                raise HTTPException(
                    status_code=429,
                    detail="并发请求过多，请稍后再试",
                )
            self._concurrency[user_id] += 1

    def release(self, user_id: int) -> None:
        """释放并发名额。同步实现，供流式生成器 finally 安全调用。"""
        if self.max_concurrent <= 0:
            return
        if self._concurrency[user_id] > 0:
            self._concurrency[user_id] -= 1


limiter = RateLimiter()


def configure(per_min: int, max_concurrent: int) -> None:
    limiter.per_min = per_min
    limiter.max_concurrent = max_concurrent