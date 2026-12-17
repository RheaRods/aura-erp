// Data mode of the Owner Console.
//   live (default)  every number comes from the Laravel API (VITE_API_URL). If a number cannot be supplied it says so.
//   demo            VITE_OWNER_DEMO=true: the built-in sample data in data.js / analytics.js, with a banner on every page.
// Sample data is never shown in live mode, not even as a fallback when the API is down.
export const DEMO = import.meta.env.VITE_OWNER_DEMO === 'true';
