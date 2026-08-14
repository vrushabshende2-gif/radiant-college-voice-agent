import { useEffect, useState } from 'react';
import { apiUrl } from '../lib.js';
export function usePolling(url, interval = 4000) {
  const [data, setData] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = async () => { try { const response = await fetch(apiUrl(url)); if (!response.ok) throw new Error('Could not refresh data.'); setData(await response.json()); setError(''); } catch (err) { setError(err.message); } finally { setLoading(false); } };
  useEffect(() => { load(); const id = setInterval(load, interval); return () => clearInterval(id); }, [url, interval]);
  return { data, loading, error, refresh: load };
}
