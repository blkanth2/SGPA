import { useEffect, useState } from 'react';
import client from '../api/client';

export function useRegulations() {
  const [regulations, setRegulations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    client
      .get('/regulations')
      .then(({ data }) => {
        if (active) setRegulations(data.regulations);
      })
      .catch(() => {
        if (active) setError('Could not load regulations. Is the API running?');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { regulations, loading, error };
}

export function useRegulationDetail(code) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!code) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError('');
    client
      .get(`/regulations/${code}`)
      .then(({ data }) => {
        if (active) setDetail(data);
      })
      .catch(() => {
        if (active) setError('Could not load this regulation.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  return { detail, loading, error };
}
