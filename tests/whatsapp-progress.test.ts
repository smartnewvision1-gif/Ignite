import { describe, expect, it } from 'vitest';
import {
  buildPupilDebriefWhatsAppMessage,
  buildWhatsAppDirectUrl,
  formatUkWhatsAppNumber,
  mapSkillsToSixCompetencies,
} from '../src/lib/whatsappDebrief';
import { matchClientFaqFallback, safeReadJsonResponse } from '../src/lib/safeJson';
import { INITIAL_SITE_SETTINGS } from '../src/data/seedData';
import { createSeedSkills } from '../src/data/dvsaSkillsData';

describe('WhatsApp debrief formatting & Alisha safe JSON fallback', () => {
  it('formats UK WhatsApp numbers by stripping spaces and replacing leading 0 with 44', () => {
    expect(formatUkWhatsAppNumber('07700 900123')).toBe('447700900123');
    expect(formatUkWhatsAppNumber('447700900123')).toBe('447700900123');
    expect(formatUkWhatsAppNumber('+44 7700 900123')).toBe('447700900123');
    expect(formatUkWhatsAppNumber('')).toBe('');
  });

  it('builds wa.me URL with pupil number when saved or contact-picker URL when empty', () => {
    const msg = buildPupilDebriefWhatsAppMessage({
      pupilName: 'Aisha Patel',
      instructorName: 'Mohammed Farukh Khan',
      whatWentWell: 'Confident clutch control and smooth mirror checks.',
      focusNextLesson: 'Multi-lane positioning at Longford Island.',
      testReadyScore: 76,
      progressLink: 'https://www.ignitedrivingacademy.com/progress/abc123token456789',
      academyPhone: '0786 66 77 66 7',
    });

    expect(msg).toContain('What Went Well');
    expect(msg).toContain('Focus for Next Lesson');
    expect(msg).toContain('76%');
    expect(msg).not.toContain('Instructor Prep Briefing');
    expect(msg).not.toContain('PRIVATE');

    const withPhone = buildWhatsAppDirectUrl('07700 900123', msg);
    expect(withPhone.startsWith('https://wa.me/447700900123?text=')).toBe(true);

    const withoutPhone = buildWhatsAppDirectUrl('', msg);
    expect(withoutPhone.startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('maps the 27 DVSA skills cleanly into the 6 requested competency groups', () => {
    const groups = mapSkillsToSixCompetencies(createSeedSkills('developing'));
    expect(groups.map((g) => g.label)).toEqual([
      'Control',
      'Junctions & Roundabouts',
      'Positioning & Mirrors',
      'Manoeuvres',
      'Independent Driving',
      'Show Me/Tell Me',
    ]);
    for (const g of groups) {
      expect(g.level).toBeGreaterThanOrEqual(1);
      expect(g.level).toBeLessThanOrEqual(5);
    }
  });

  it('parses empty or malformed responses safely without throwing Unexpected end of JSON input', async () => {
    const emptyRes = new Response('', { status: 500 });
    const emptyParsed = await safeReadJsonResponse(emptyRes);
    expect(emptyParsed.data).toBeNull();
    expect(emptyParsed.parseError).toBe(false);

    const htmlRes = new Response('<html>502 Bad Gateway</html>', { status: 502 });
    const htmlParsed = await safeReadJsonResponse(htmlRes);
    expect(htmlParsed.data).toBeNull();
    expect(htmlParsed.parseError).toBe(true);

    const okRes = new Response(JSON.stringify({ reply: 'Hello' }), { status: 200 });
    const okParsed = await safeReadJsonResponse<{ reply: string }>(okRes);
    expect(okParsed.data?.reply).toBe('Hello');
    expect(okParsed.parseError).toBe(false);
  });

  it('answers CV1–CV6 and exact pricing FAQs via matchClientFaqFallback', () => {
    const cvReply = matchClientFaqFallback(
      INITIAL_SITE_SETTINGS,
      'Do you pick up in my postcode (CV1–CV6)?'
    );
    expect(cvReply).toContain('CV1–CV6');
    expect(cvReply).toContain('Coventry');

    const priceReply = matchClientFaqFallback(
      INITIAL_SITE_SETTINGS,
      'What are your lesson prices & block deals?'
    );
    expect(priceReply).toContain('£36');
    expect(priceReply).toContain('£68');
    expect(priceReply).toContain('£170');
    expect(priceReply).toContain('£330');
    expect(priceReply).toContain('£640');
    expect(priceReply).toContain('£500');
    expect(priceReply).toContain('£900');
    expect(priceReply).toContain('£1,300');
    expect(priceReply).toContain('£1,700');
    expect(priceReply).toContain('Practical test fee is not included.');
  });
});
