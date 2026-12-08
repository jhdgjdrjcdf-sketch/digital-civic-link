"""
Base cache backend abstract class
"""
import abc
from typing import Any, Dict, List, Optional, Union


def scan_cursor_is_complete(cursor: Any) -> bool:
    """Return whether a Redis-compatible scan cursor represents completion."""
    return (
        cursor is None
        or cursor == 0
        or cursor == "0"
        or cursor == b"0"
        or cursor == ""
        or cursor == b""
    )


async def scan_all_keys(cache: "CacheBackend", match: str, count: int) -> List[str]:
    """Collect matching keys before callers mutate the cache."""
    cursor: Any = "0"
    seen_cursors = set()
    keys = []

    while True:
        next_cursor, batch = await cache.scan(cursor, match, count)
        keys.extend(batch)
        if scan_cursor_is_complete(next_cursor):
            return list(dict.fromkeys(keys))

        cursor_token = next_cursor.decode("ascii") if isinstance(next_cursor, bytes) else str(next_cursor)
        if cursor_token in seen_cursors:
            raise RuntimeError("Cache scan cursor did not advance")
        seen_cursors.add(cursor_token)
        cursor = next_cursor


class CacheBackend(abc.ABC):
    """
    Abstract base class for cache backends
    
    All cache implementations must extend this class and implement its methods
    """
    
    @abc.abstractmethod
    async def init(self) -> None:
        """Initialize the cache backend"""
        pass
    
    @abc.abstractmethod
    async def close(self) -> None:
        """Close the cache backend"""
        pass
    
    @abc.abstractmethod
    async def get(self, key: str) -> Optional[str]:
        """
        Get a value from the cache
        
        Args:
            key: Cache key
            
        Returns:
            The cached string value or None if not found
        """
        pass
    
    @abc.abstractmethod
    async def set(self, key: str, value: str, ex: Optional[int] = None) -> bool:
        """
        Set a value in the cache
        
        Args:
            key: Cache key
            value: Value to store (string)
            ex: Expiration time in seconds
            
        Returns:
            True if successful
        """
        pass
    
    @abc.abstractmethod
    async def delete(self, *keys: str) -> int:
        """
        Delete one or more keys from the cache
        
        Args:
            keys: One or more keys to delete
            
        Returns:
            Number of keys deleted
        """
        pass
    
    @abc.abstractmethod
    async def scan(self, cursor: Any, match: str, count: int) -> tuple[Any, List[str]]:
        """
        Scan the cache for keys matching a pattern
        
        Args:
            cursor: Cursor for pagination
            match: Pattern to match
            count: Number of items to return per batch
            
        Returns:
            A tuple of (next_cursor, keys)
        """
        pass
    
    @abc.abstractmethod
    async def flush(self) -> bool:
        """
        Clear all cached data
        
        Returns:
            True if successful
        """
        pass
