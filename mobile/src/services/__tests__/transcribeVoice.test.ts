/**
 * transcribeVoice — thin wrapper around the ai-transcribe edge function.
 */
jest.mock('../supabaseClient', () => ({
  supabase: { functions: { invoke: jest.fn() } },
}));

import { supabase } from '../supabaseClient';
import { transcribeVoice } from '../transcribeVoice';

const invoke = supabase.functions.invoke as jest.Mock;

beforeEach(() => invoke.mockReset());

describe('transcribeVoice', () => {
  it('short-circuits an empty recording', async () => {
    expect(await transcribeVoice('')).toBe('');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('sends the audio with its hints and trims the text', async () => {
    invoke.mockResolvedValue({ data: { text: '  rice with dal  ' }, error: null });
    expect(
      await transcribeVoice('AAAA', { mimeType: 'audio/m4a', prompt: 'rice, dal', language: 'en-IN' }),
    ).toBe('rice with dal');
    expect(invoke).toHaveBeenCalledWith('ai-transcribe', {
      body: { audio: 'AAAA', mimeType: 'audio/m4a', prompt: 'rice, dal', language: 'en-IN' },
    });
  });

  it('returns an empty string when nothing was heard', async () => {
    invoke.mockResolvedValue({ data: {}, error: null });
    expect(await transcribeVoice('AAAA')).toBe('');
  });

  it('throws when the function call fails', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(transcribeVoice('AAAA')).rejects.toThrow('boom');
  });
});
