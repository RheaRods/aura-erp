"""Vendor discovery: finds vendors on the web for a procurement request.

Retrieval and extraction only. It never ranks vendors (Rhea's scoring does that)
and never writes to the database (Laravel does, after a manager approves).
"""
