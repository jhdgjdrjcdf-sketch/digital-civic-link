"""
Caching decorators for function and API response caching
"""
import functools
import hashlib
import inspect
import json
import logging
from typing import Any, Callable, Dict, Optional, Tuple

from fastapi import Request
from fastapi.encoders import jsonable_encoder

from src.cache.backends.base import CacheBackend
from src.cache.backends.factory import get_cache_backend
from src.cache.backends.base import scan_all_keys
from src.core.config import settings


logger = logging.getLogger(__name__)


def _get_cache_key(
    prefix: str,
    func_name: str,
    args_dict: Dict[str, Any]
) -> str:
    """
    Generate a cache key from function name and arguments
    """
    # Create a deterministic string representation of args and kwargs
    args_str = json.dumps(jsonable_encoder(args_dict), sort_keys=True)
    
    # Create a hash of the arguments to keep key length reasonable
    args_hash = hashlib.sha256(args_str.encode()).hexdigest()
    
    # Combine function name and args hash into a key
    return f"{prefix}:{func_name}:{args_hash}"


def cached(
    ttl: int = None,
    key_prefix: str = "cache",
    key_builder: Callable = None,
    exclude_keys: Tuple[str] = ("self", "cls", "request", "db"),
):
    """
    Decorator for caching function return values in Redis
    
    Args:
        ttl: Time to live in seconds. Defaults to settings.CACHE_TTL_SECONDS.
        key_prefix: Prefix for the cache key to namespace keys
        key_builder: Custom function to build the cache key
        exclude_keys: Parameter names to exclude from key generation
    """    
    def decorator(func):
        # Get function signature for parameter names
        sig = inspect.signature(func)
        func_name = func.__qualname__
        
        @functools.wraps(func)
        async def wrapper(*args, **kwargs):
            cache_backend = kwargs.pop("cache", None)
            if cache_backend is None:
                try:
                    cache_backend = get_cache_backend()
                except Exception:
                    logger.warning("Cache backend unavailable; bypassing cache")
                    return await func(*args, **kwargs)

            # Build a dictionary of all arguments with their parameter names
            bound_args = sig.bind(*args, **kwargs)
            bound_args.apply_defaults()
            arg_dict = {
                k: v
                for k, v in bound_args.arguments.items()
                if k not in exclude_keys and not isinstance(v, (CacheBackend, Request))
            }

            # Generate the cache key
            try:
                if key_builder:
                    cache_key = key_builder(*args, **kwargs)
                else:
                    cache_key = _get_cache_key(key_prefix, func_name, arg_dict)

                cached_value = await cache_backend.get(cache_key)
                if cached_value is not None:
                    try:
                        return json.loads(cached_value)
                    except (TypeError, ValueError):
                        logger.warning("Ignoring invalid serialized cache value")
            except Exception:
                logger.warning("Cache read failed; bypassing cache")
                return await func(*args, **kwargs)

            result = await func(*args, **kwargs)

            try:
                serialized = json.dumps(jsonable_encoder(result))
            except (TypeError, ValueError, OverflowError):
                logger.debug("Result is not cache-serializable; bypassing cache")
                return result

            actual_ttl = ttl if ttl is not None else settings.CACHE_TTL_SECONDS
            try:
                await cache_backend.set(cache_key, serialized, ex=actual_ttl)
            except Exception:
                logger.warning("Cache write failed")

            return result
        return wrapper
    return decorator


def invalidate_cache(
    key_pattern: str
):
    """
    Decorator for invalidating cache keys matching a pattern
    
    Args:
        key_pattern: Key pattern to match for invalidation (e.g., "user:*")
    """
    def decorator(func):
        @functools.wraps(func)
        async def wrapper(*args, **kwargs):
            cache_backend = kwargs.pop("cache", None)
            if cache_backend is None:
                try:
                    cache_backend = get_cache_backend()
                except Exception:
                    logger.warning("Cache backend unavailable; skipping invalidation")
                    return await func(*args, **kwargs)
            # Call the original function first
            result = await func(*args, **kwargs)
            
            # Invalidate matching cache keys
            try:
                keys = await scan_all_keys(cache_backend, key_pattern, 100)
                deleted_count = 0
                for offset in range(0, len(keys), 100):
                    deleted_count += await cache_backend.delete(*keys[offset:offset + 100])
                logger.info(f"Invalidated {deleted_count} cache keys matching '{key_pattern}'")
            except Exception:
                logger.warning("Cache invalidation failed")
                
            return result
        
        return wrapper
    
    return decorator
