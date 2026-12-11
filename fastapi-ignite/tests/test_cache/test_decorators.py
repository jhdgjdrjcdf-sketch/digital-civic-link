"""
Tests for caching functionality
"""
import uuid

import pytest
from unittest import mock

from src.cache.decorators import cached, invalidate_cache
from src.db.models.item import Item


@pytest.mark.asyncio
@mock.patch("src.cache.decorators.get_cache_backend")
async def test_cached_decorator(get_cache_backend):
    """
    Test the cached decorator functionality
    """
    # Mock Redis get and set methods
    mock_redis = mock.AsyncMock()
    mock_redis.get.return_value = None
    mock_redis.set.return_value = True
    get_cache_backend.return_value = mock_redis
    
    # Create a function with the cached decorator
    call_count = 0
    
    @cached(ttl=60, key_prefix="test")
    async def test_function(a: int, b: str) -> dict:
        nonlocal call_count
        call_count += 1
        return {"a": a, "b": b}
    
    # Call function first time (should miss cache)
    result1 = await test_function(1, "test", cache=mock_redis)
    assert result1 == {"a": 1, "b": "test"}
    assert call_count == 1
    
    # Redis get should have been called, but returned None
    mock_redis.get.assert_called_once()
    
    # Redis set should have been called once
    mock_redis.set.assert_called_once()
    
    # Reset mocks for next call
    mock_redis.reset_mock()
    
    # Set up mock to return a cached result
    mock_redis.get.return_value = '{"a": 1, "b": "test"}'
    
    # Call function second time with same args (should hit cache)
    result2 = await test_function(1, "test", cache=mock_redis)
    assert result2 == {"a": 1, "b": "test"}
    
    # Function should not have been called again
    assert call_count == 1
    
    # Redis get should have been called
    mock_redis.get.assert_called_once()
    
    # Redis set should not have been called
    mock_redis.set.assert_not_called()
    
    # Reset mocks for next call
    mock_redis.reset_mock()
    
    # Call function with different args (should miss cache)
    mock_redis.get.return_value = None
    result3 = await test_function(2, "test", cache=mock_redis)
    assert result3 == {"a": 2, "b": "test"}
    
    # Function should have been called again
    assert call_count == 2
    
    # Redis get and set should have been called
    mock_redis.get.assert_called_once()
    mock_redis.set.assert_called_once()


@pytest.mark.asyncio
@mock.patch("src.cache.decorators.get_cache_backend")
async def test_cache_key_builder(get_cache_backend):
    """
    Test custom key builder for cached decorator
    """
    # Mock Redis
    mock_redis = mock.AsyncMock()
    mock_redis.get.return_value = None
    mock_redis.set.return_value = True
    get_cache_backend.return_value = mock_redis
    
    # Custom key builder function
    def custom_key_builder(*args, **kwargs) -> str:
        user_id = kwargs.get("user_id", "unknown")
        action = kwargs.get("action", "default")
        return f"custom:{user_id}:{action}"
    
    # Create a function with the cached decorator and custom key builder
    call_count = 0
    
    @cached(ttl=60, key_builder=custom_key_builder)
    async def test_function(user_id: str, action: str) -> dict:
        nonlocal call_count
        call_count += 1
        return {"user_id": user_id, "action": action}
    
    # Call function
    result = await test_function(user_id="123", action="test", cache=mock_redis)
    assert result == {"user_id": "123", "action": "test"}
    assert call_count == 1
    
    # The key should have been built using the custom key builder
    mock_redis.get.assert_called_once()
    args, kwargs = mock_redis.get.call_args
    assert args[0] == "custom:123:test"


@pytest.mark.asyncio
@mock.patch("src.cache.decorators.get_cache_backend")
async def test_function_errors_are_not_retried(get_cache_backend):
    cache_backend = mock.AsyncMock()
    cache_backend.get.return_value = None
    get_cache_backend.return_value = cache_backend
    call_count = 0

    @cached()
    async def failing_function():
        nonlocal call_count
        call_count += 1
        raise RuntimeError("application error")

    with pytest.raises(RuntimeError, match="application error"):
        await failing_function()

    assert call_count == 1


@pytest.mark.asyncio
async def test_serialization_failure_does_not_repeat_function():
    cache = mock.AsyncMock()
    cache.get.return_value = None
    calls = 0

    class NotSerializable:
        __slots__ = ()

    @cached(ttl=60)
    async def get_value():
        nonlocal calls
        calls += 1
        return NotSerializable()

    result = await get_value(cache=cache)

    assert isinstance(result, NotSerializable)
    assert calls == 1
    cache.set.assert_not_called()


@pytest.mark.asyncio
async def test_sqlalchemy_model_is_serialized_for_cache():
    cache = mock.AsyncMock()
    cache.get.return_value = None

    @cached(ttl=60)
    async def get_item():
        return Item(name="Cached item", description=None, is_active=True)

    item = await get_item(cache=cache)

    cache.set.assert_awaited_once()
    serialized = cache.set.await_args.args[1]
    assert '"name": "Cached item"' in serialized
    assert '"is_active": true' in serialized
    assert item.name == "Cached item"


@pytest.mark.asyncio
async def test_uuid_arguments_can_be_used_in_cache_keys():
    cache = mock.AsyncMock()
    cache.get.return_value = None
    item_id = uuid.uuid4()

    @cached(ttl=60)
    async def get_item(item_id):
        return {"id": str(item_id)}

    assert await get_item(item_id, cache=cache) == {"id": str(item_id)}
    cache.get.assert_awaited_once()
    cache.set.assert_awaited_once()


@pytest.mark.asyncio
async def test_cache_invalidation_accepts_injected_backend():
    cache = mock.AsyncMock()
    cache.scan.return_value = ("0", ["item:one"])
    cache.delete.return_value = 1
    calls = 0

    @invalidate_cache(key_pattern="item:*")
    async def update_item():
        nonlocal calls
        calls += 1
        return "updated"

    result = await update_item(cache=cache)

    assert result == "updated"
    assert calls == 1
    cache.scan.assert_awaited_once_with("0", "item:*", 100)
    cache.delete.assert_awaited_once_with("item:one")
