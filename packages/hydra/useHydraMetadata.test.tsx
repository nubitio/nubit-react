import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoreHttpProvider, type CoreHttpClient } from '@nubitio/core';
import { useHydraMetadata } from './useHydraMetadata';
import { readStoredApiDoc, storeApiDoc } from './apiDocStore';
import type { ApiDoc } from './types';

function hydraDoc(title: string) {
  return { '@type': 'ApiDocumentation', title, supportedClass: [] };
}

function clientServing(title: string) {
  const get = vi.fn(async (url: string) => ({
    data: url === '/api' ? { '@id': '/api', product: '/api/products' } : hydraDoc(title),
  }));
  return { client: { get } as unknown as CoreHttpClient, get };
}

function render(client: CoreHttpClient) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <CoreHttpProvider client={client}>{children}</CoreHttpProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useHydraMetadata(), { wrapper });
}

const titleOf = (apiDoc: ApiDoc | undefined) =>
  (apiDoc?.doc as { title?: string } | undefined)?.title;

describe('useHydraMetadata keeps the documentation between page loads', () => {
  afterEach(() => localStorage.clear());

  it('waits for the network the first time and keeps what it got', async () => {
    const { client } = clientServing('v1');
    const { result } = render(client);

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(titleOf(result.current.data)).toBe('v1'));
    await waitFor(() => expect(titleOf(readStoredApiDoc('en'))).toBe('v1'));
  });

  it('shows the kept copy at once and replaces it with a fresh fetch', async () => {
    storeApiDoc('en', { format: 'hydra', doc: hydraDoc('kept') } as unknown as ApiDoc);
    const { client, get } = clientServing('fresh');
    const { result } = render(client);

    expect(result.current.isLoading).toBe(false);
    expect(titleOf(result.current.data)).toBe('kept');
    await waitFor(() => expect(titleOf(result.current.data)).toBe('fresh'));
    expect(get).toHaveBeenCalledWith('/api/docs.jsonld');
    expect(titleOf(readStoredApiDoc('en'))).toBe('fresh');
  });

  it('ignores a corrupt entry', () => {
    localStorage.setItem('nubit:api-doc:v1:en', '{not json');
    expect(readStoredApiDoc('en')).toBeUndefined();
    localStorage.setItem('nubit:api-doc:v1:en', JSON.stringify({ format: 'other' }));
    expect(readStoredApiDoc('en')).toBeUndefined();
  });
});
