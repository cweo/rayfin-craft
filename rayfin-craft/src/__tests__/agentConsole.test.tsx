import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LiveScreenOverlay } from '@/components/LiveScreenOverlay';

vi.mock('@/services/fabricLive', () => ({
  liveMode: () => 'snapshots',
  relayAlive: vi.fn(async () => true),
  fetchAgentSamples: vi.fn(async (agent: string) =>
    agent === 'gold-agent'
      ? [
          {
            question:
              'Which guild built the most bridges? Reply in plain text, no files.',
            answer: "I don't have information about guilds.",
            provenance: 'captured earlier',
          },
        ]
      : []
  ),
  askAgentLive: vi.fn(async (agent: string, q: string) => ({
    question: q,
    answer:
      agent === 'ontology-agent'
        ? 'OneLake Voyagers built 8 bridges.'
        : "I don't have guild data.",
    provenance: `REAL answer from ${agent}`,
  })),
  fetchMirrorTop10: vi.fn(async () => null),
  fetchMedallionState: vi.fn(async () => null),
}));

describe('AgentConsole (via LiveScreenOverlay)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('runs a question live on click and tags it "without ontology"', async () => {
    render(
      <LiveScreenOverlay kind="agent-direct" userId="u1" onClose={() => {}} />
    );
    const chip = await screen.findByRole('button', {
      name: 'Which guild built the most bridges?',
    });
    await waitFor(() => expect(chip).toBeEnabled());
    fireEvent.click(chip);
    await waitFor(() =>
      expect(screen.getByText('without ontology')).toBeInTheDocument()
    );
    const { askAgentLive } = await import('@/services/fabricLive');
    expect(askAgentLive).toHaveBeenCalledWith(
      'gold-agent',
      'Which guild built the most bridges? Reply in plain text, no files.',
      'u1',
      expect.any(Function)
    );
  });

  it('shows the side-by-side comparison with both tags on the ontology console', async () => {
    render(
      <LiveScreenOverlay kind="agent-ontology" userId="u1" onClose={() => {}} />
    );
    const chip = await screen.findByRole('button', {
      name: 'Which guild built the most bridges?',
    });
    await waitFor(() => expect(chip).toBeEnabled());
    fireEvent.click(chip);
    // Left column: snapshot fallback from the direct agent; right: live.
    await waitFor(() => {
      expect(screen.getByText('without ontology')).toBeInTheDocument();
      expect(screen.getByText('with ontology')).toBeInTheDocument();
    });
    const { askAgentLive } = await import('@/services/fabricLive');
    expect(askAgentLive).toHaveBeenCalledWith(
      'ontology-agent',
      expect.stringContaining('Which guild built the most bridges?'),
      'u1',
      expect.any(Function)
    );
  });
});
