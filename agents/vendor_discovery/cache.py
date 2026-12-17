import time


class TTLCache:
    """Tiny in-memory cache so repeat searches for the same product and city don't spend credits."""

    def __init__(self, ttl_seconds: int = 6 * 3600):
        self.ttl = ttl_seconds
        self._d: dict = {}

    def get(self, key):
        hit = self._d.get(key)
        if hit and time.time() - hit[0] < self.ttl:
            return hit[1]
        self._d.pop(key, None)
        return None

    def set(self, key, value):
        self._d[key] = (time.time(), value)
