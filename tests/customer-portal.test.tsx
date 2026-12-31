// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomerBookingPortal } from '../src/components/CustomerBookingPortal';
import { FaqSection } from '../src/components/FaqSection';
import { PracticalTestGuideSection } from '../src/components/PracticalTestGuideSection';
import { PublicWebsite } from '../src/components/PublicWebsite';
import { ReviewsSection } from '../src/components/ReviewsSection';
import { RoundaboutsGuide } from '../src/components/RoundaboutsGuide';
import { PassGallerySection } from '../src/components/PassGallerySection';
import { AdminSecurityCenter } from '../src/components/AdminSecurityCenter';
import {
  INITIAL_GOOGLE_REVIEWS,
  INITIAL_INSTRUCTORS,
  INITIAL_PASS_POSTS,
  INITIAL_SECURITY_CHECKLIST,
  INITIAL_SITE_SETTINGS,
} from '../src/data/seedData';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CustomerBookingPortal UI & availability finder', () => {
  it('loads open Europe/London availability slots and opens bank transfer payment confirmation modal when clicking Book Slot', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/checkout')) {
        return {
          ok: true,
          json: async () => ({
            bookingId: 'IGN-TEST-101',
            totalAmount: 68,
            status: 'pending',
          }),
        } as Response;
      }
      const futureDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
      return {
        ok: true,
        json: async () => ({
          date: futureDate,
          timezone: 'Europe/London',
          slots: [
            {
              instructorId: 'inst-1',
              instructorName: 'Mohammed Farukh Khan',
              vehicle: 'BMW 320d M Sport (Manual)',
              date: futureDate,
              time: '10:00',
              durationHours: 2,
              timezone: 'Europe/London',
            },
          ],
        }),
      } as Response;
    });

    const onOpenCheckout = vi.fn();
    render(
      <CustomerBookingPortal
        settings={{
          ...INITIAL_SITE_SETTINGS,
          bankTransferEnabled: true,
          bankAccountName: 'Ignite Driving Academy',
          bankSortCode: '12-34-56',
          bankAccountNumber: '12345678',
          bankReferenceHint: 'Please use your full name as the payment reference so we can match your payment to your booking.',
        }}
        onNavigatePublic={vi.fn()}
        onOpenCheckout={onOpenCheckout}
        onOpenLegalDoc={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Mohammed Farukh Khan/i)).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Book Slot/i }));

    // Does NOT bypass payment step
    expect(onOpenCheckout).not.toHaveBeenCalled();

    // Opens booking & payment confirmation modal without exposing raw sort code or account number
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Confirm Slot & Payment Details/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Pay by Bank Transfer \(No Fee\)/i).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText(/Bank transfer details are sent securely on WhatsApp or email once your lesson slot is confirmed/i).length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/12-34-56/)).not.toBeInTheDocument();
    expect(screen.queryByText(/12345678/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Split into 2/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/50% deposit/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Alex Learner' } });
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'alex@example.com' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Booking Request/i }));

    await waitFor(() => {
      expect(screen.getByText(/Booking submitted — pending payment verification/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Reference IGN-TEST-101/i)).toBeInTheDocument();
  });

  it('rejects non-Coventry Warwick CV34 registration postcode client-side before sending', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ slots: [] }),
    } as Response);

    render(
      <CustomerBookingPortal
        settings={INITIAL_SITE_SETTINGS}
        onNavigatePublic={vi.fn()}
        onOpenCheckout={vi.fn()}
        onOpenLegalDoc={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Register$/i }));

    const postcodeInput = screen.getByPlaceholderText('CV1 2GT');
    fireEvent.change(postcodeInput, { target: { value: 'CV34 4AN' } });

    const nameInput = postcodeInput.closest('form')?.querySelector('input[type="text"]');
    if (nameInput) fireEvent.change(nameInput, { target: { value: 'Warwick Learner' } });

    const emailInput = postcodeInput.closest('form')?.querySelector('input[type="email"]');
    if (emailInput) fireEvent.change(emailInput, { target: { value: 'warwick@example.com' } });

    const passInput = postcodeInput.closest('form')?.querySelector('input[type="password"]');
    if (passInput) fireEvent.change(passInput, { target: { value: 'StrongPassword123' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Learner Account/i }));

    await waitFor(() => {
      expect(screen.getByText(/Coventry postcodes only \(CV1–CV6\)/i)).toBeInTheDocument();
    });
  });

  it('renders website FAQ section with category filtering and opens learner portal action', () => {
    const onOpenCustomerPortal = vi.fn();
    render(
      <FaqSection
        settings={INITIAL_SITE_SETTINGS}
        onOpenCustomerPortal={onOpenCustomerPortal}
        onOpenLegalDoc={vi.fn()}
      />
    );

    expect(screen.getByText(/Where do Ignite Driving Academy driving lessons start\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Refunds & Notice/i }));
    expect(screen.getByText(/14-day cancellation right/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Open Learners Portal/i }));
    expect(onOpenCustomerPortal).toHaveBeenCalledTimes(1);
  });

  it('moves Client/Learner Login into the slim header menu directory and displays full scrollable menu links', () => {
    const onOpenCustomerPortal = vi.fn();
    render(
      <PublicWebsite
        settings={INITIAL_SITE_SETTINGS}
        instructors={INITIAL_INSTRUCTORS}
        reviews={[]}
        reviewScreenshots={[]}
        passPosts={[]}
        promoActive={true}
        onTogglePromo={vi.fn()}
        onOpenReviewsAdmin={vi.fn()}
        onOpenGalleryAdmin={vi.fn()}
        staffUnlocked={false}
        onOpenCheckout={vi.fn()}
        onOpenConcierge={vi.fn()}
        onApplyOgFromAi={vi.fn()}
        pushPermission="default"
        onEnableWebPush={vi.fn()}
        onOpenCustomerPortal={onOpenCustomerPortal}
        onOpenLegalDoc={vi.fn()}
      />
    );

    const header = document.querySelector('header');
    expect(header).not.toBeNull();
    // Slim header uses the uploaded Ignite crest/banner logo image and moves Client/Learner Login into Menu & Learners Hub
    expect(header?.textContent).not.toContain('Client/Learner Login');
    const headerImg = header?.querySelector('img');
    expect(headerImg).not.toBeNull();
    expect(headerImg?.getAttribute('src')).toBe('/assets/aistudio/image_ac18af03.png');

    // Front-page hero showcase uses the updated banner image (High First-Time Pass Rate · Training Car)
    const heroImg = screen.getByAltText(/Ignite Driving Academy Coventry — dual-control blue training cars/i);
    expect(heroImg).toHaveAttribute('src', '/assets/aistudio/hero_front_banner_high_pass.jpg');

    const menuButton = screen.getByRole('button', { name: /Toggle full navigation menu/i });
    fireEvent.click(menuButton);

    const menu = screen.getByRole('menu', { name: /Full site navigation menu/i });
    expect(menu.className).toContain('overflow-y-auto');
    const menuLoginButton = screen.getByRole('menuitem', { name: /Client\/Learner Login/i });
    expect(menuLoginButton).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Ask Alisha \(AI Assistant\)/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Roundabout Aerial Guide/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /How Practical Test Works \(~40 Mins\)/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Show Me, Tell Me Questions \(21 Q&As\)/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Examiner's Marking Sheet \(DL25\)/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /3-Day Payment Policy/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Frequently Asked Questions \(FAQ\)/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Get the App \(iOS \/ Android\)/i })).toBeInTheDocument();

    const nationalStdLink = screen.getByRole('menuitem', {
      name: /National Standard for Driver and Rider Training/i,
    });
    expect(nationalStdLink).toHaveAttribute(
      'href',
      'https://www.gov.uk/government/publications/national-standard-for-driver-and-rider-training'
    );

    fireEvent.click(menuLoginButton);
    expect(onOpenCustomerPortal).toHaveBeenCalledTimes(1);
  });

  it('displays 91 reviews, independence disclaimer, 3-day payment policy, Bayton Road Test Centre map/directions, DL25 examiner sheet, and toggles Automatic selector cleanly', () => {
    const baseProps = {
      instructors: INITIAL_INSTRUCTORS,
      reviews: [],
      reviewScreenshots: [],
      passPosts: [],
      promoActive: true,
      onTogglePromo: vi.fn(),
      onOpenReviewsAdmin: vi.fn(),
      onOpenGalleryAdmin: vi.fn(),
      staffUnlocked: false,
      onOpenCheckout: vi.fn(),
      onOpenConcierge: vi.fn(),
      onApplyOgFromAi: vi.fn(),
      pushPermission: 'default' as const,
      onEnableWebPush: vi.fn(),
      onOpenCustomerPortal: vi.fn(),
      onOpenLegalDoc: vi.fn(),
    };

    const { rerender } = render(<PublicWebsite settings={INITIAL_SITE_SETTINGS} {...baseProps} />);

    // 91 Google reviews + zero London / East Sussex references + staff-only AI/Voice tools hidden from public visitors
    expect(screen.getAllByText(/91/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Ignite.{0,20}London|East Sussex/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /AI Agents Suite \(8\)/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Voice Agents \(4\)/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Smart Scheduler/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Lesson Coach/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Marketing Engine/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Readiness Predictor/i })).toBeInTheDocument();

    // Once staff/admin login is unlocked, internal AI, Voice & Scheduler tools become visible
    rerender(<PublicWebsite settings={INITIAL_SITE_SETTINGS} {...baseProps} staffUnlocked={true} />);
    expect(screen.getByRole('button', { name: /AI Agents Suite \(8\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voice Agents \(4\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Smart Scheduler/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lesson Coach/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Marketing Engine/i })).toBeInTheDocument();
    rerender(<PublicWebsite settings={INITIAL_SITE_SETTINGS} {...baseProps} staffUnlocked={false} />);

    // Middle hero highlights: Client Centered Coaching & Skills for Life tabs + animated colourful Learners Hub icons
    expect(screen.getAllByText(/Client Centered Coaching/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/^Client Coaching$/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Skills for Life/i).length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('[data-animated-icon="prices"]')).not.toBeNull();
    expect(document.querySelector('[data-animated-icon="policy"]')).not.toBeNull();
    expect(document.querySelector('[data-animated-icon="theory"]')).not.toBeNull();
    expect(document.querySelector('[data-animated-icon="roundabouts"]')).not.toBeNull();

    // 3-Day Payment Policy
    expect(
      screen.getByText(/How our 3-day payment policy confirms your booking/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/3 days \(payment deadline\)/i)).toBeInTheDocument();

    // Bayton Road Test Centre photo, map & navigation link
    expect(screen.getAllByText(/Bayton Road Industrial Estate, Exhall, CV7 9EJ/i).length).toBeGreaterThan(0);
    expect(screen.getByTitle(/Coventry DVSA Practical Test Centre Map/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Navigate to Bayton Road \(CV7 9EJ\)/i })
    ).toHaveAttribute('href', expect.stringContaining('Bayton+Road+Industrial+Estate'));

    // Examiner's Marking Sheet (Form DL25) photo & fault explainer
    expect(
      screen.getByRole('heading', { name: /Examiner’s Marking Sheet & How Scoring Works/i })
    ).toBeInTheDocument();
    expect(
      screen.getByAltText(/UK DVSA Practical Driving Test Examiner Marking Sheet Form DL25/i)
    ).toBeInTheDocument();
    const testCentreImg = screen.getByAltText(
      /Coventry DVSA Practical Test Centre · Bayton Road Industrial Estate, Exhall, CV7 9EJ/i
    );
    expect(testCentreImg).toBeInTheDocument();
    expect(testCentreImg).toHaveAttribute('src', '/assets/coventry-dvsa-test-centre.jpg');

    // Automatic transmission button hidden in Hero console while automaticLessonsEnabled = false
    const heroForm = document.querySelector('form.hero-booking-console');
    expect(heroForm).not.toBeNull();
    expect(heroForm?.textContent).toContain('Manual');
    expect(heroForm?.textContent).toContain('Intensive');
    expect(heroForm?.textContent).not.toContain('Automatic');

    // Enabling Automatic updates Hero console immediately
    rerender(
      <PublicWebsite
        settings={{ ...INITIAL_SITE_SETTINGS, automaticLessonsEnabled: true }}
        {...baseProps}
      />
    );
    expect(heroForm?.textContent).toContain('Automatic');
  });

  it('renders Practical Driving Test (~40 mins, 1-of-4 manoeuvres, 1-in-3 emergency stop, exact examiner wordings) & all 21 Show Me, Tell Me interactive questions', () => {
    render(<PracticalTestGuideSection />);

    // Core duration & facts
    expect(screen.getByText('~40 mins')).toBeInTheDocument();
    expect(screen.getByText('~20 mins')).toBeInTheDocument();
    expect(screen.getByText('1 of 4 Picked')).toBeInTheDocument();
    expect(screen.getByText('1 in 3 Tests')).toBeInTheDocument();

    // Switch to Manoeuvres (1 of 4) & Emergency Stop tab
    fireEvent.click(screen.getByRole('tab', { name: /Manoeuvres \(1 of 4\) & E-Stop/i }));
    expect(screen.getByText(/Parallel Park at the Side of the Road/i)).toBeInTheDocument();
    expect(screen.getByText(/Reverse into a Parking Bay \(and Drive Out\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Drive Forward into a Bay & Reverse Out/i)).toBeInTheDocument();
    expect(screen.getByText(/Pull Up on the Right, Reverse 2 Car Lengths & Rejoin/i)).toBeInTheDocument();
    expect(screen.getByText(/How the Controlled Emergency Stop Works/i)).toBeInTheDocument();

    // Switch to Exact Examiner Wordings tab
    fireEvent.click(screen.getByRole('tab', { name: /Exact Examiner Wordings/i }));
    expect(screen.getByText(/Exact DVSA Examiner Wordings & What They Mean/i)).toBeInTheDocument();

    // Verify all 21 Show Me / Tell Me questions + interactive filter + self-test quiz mode
    expect(screen.getByRole('tab', { name: /All Questions \(21\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Tell Me \(14 · Before Driving\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Show Me \(7 · While Driving\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Show Me \(7 · While Driving\)/i }));
    expect(screen.getByText(/wash and clean the front windscreen/i)).toBeInTheDocument();
    expect(screen.queryByText(/anti-lock braking system \(ABS\)/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Switch to Self-Test Mode/i }));
    const revealButtons = screen.getAllByRole('button', { name: /Reveal Official Answer & Tip/i });
    expect(revealButtons.length).toBe(7);
    fireEvent.click(revealButtons[0]);
    expect(screen.getByRole('button', { name: /^Hide$/i })).toBeInTheDocument();
  });

  it('displays exact Manual Lessons (£36/£68/£170/£330/£640) and Intensive Courses (£500/£900/£1,300/£1,700) tabs with no fees and test fee note, and toggles Promotional Offer via Website Editor', () => {
    const baseProps = {
      instructors: INITIAL_INSTRUCTORS,
      reviews: [],
      reviewScreenshots: [],
      passPosts: [],
      promoActive: false,
      onTogglePromo: vi.fn(),
      onOpenReviewsAdmin: vi.fn(),
      onOpenGalleryAdmin: vi.fn(),
      staffUnlocked: false,
      onOpenCheckout: vi.fn(),
      onOpenConcierge: vi.fn(),
      onApplyOgFromAi: vi.fn(),
      pushPermission: 'default' as const,
      onEnableWebPush: vi.fn(),
      onOpenCustomerPortal: vi.fn(),
      onOpenLegalDoc: vi.fn(),
    };

    const { rerender } = render(<PublicWebsite settings={INITIAL_SITE_SETTINGS} {...baseProps} />);

    // Manual Lessons tab is active by default with exact prices and hourly rates
    expect(screen.getAllByRole('tab', { name: /Manual Lessons/i })[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByText('£36').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£68').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£170').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£330').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£640').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/£36\/hr/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/£34\/hr/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/£33\/hr/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/£32\/hr/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/before fees/i)).not.toBeInTheDocument();

    // Switch to Intensive Courses tab and verify exact prices + test fee note
    fireEvent.click(screen.getAllByRole('tab', { name: /Intensive Courses/i })[0]);
    expect(screen.getAllByText('£500').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£900').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£1,300').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('£1,700').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Practical test fee is not included\./i).length).toBeGreaterThanOrEqual(1);

    // 10% offer is hidden from standard lesson prices while studentDiscountEnabled is false
    expect(screen.queryByText(/10% off block bookings/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Promotional Offer/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Standard Prices/i })).not.toBeInTheDocument();

    // Turning Promotional Offer ON from Website Editor renders the Promotional Offer card
    rerender(
      <PublicWebsite
        settings={{ ...INITIAL_SITE_SETTINGS, studentDiscountEnabled: true }}
        {...baseProps}
      />
    );
    expect(screen.getByText(/Promotional Offer/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/10% off block bookings for verified students, paid in full \(ID required\)/i).length
    ).toBeGreaterThanOrEqual(1);
  });

  it('displays Client Centered Coaching and Skills for Life tabs plus one-tap staff Review Invite launcher when unlocked', () => {
    render(
      <PublicWebsite
        settings={INITIAL_SITE_SETTINGS}
        instructors={INITIAL_INSTRUCTORS}
        reviews={[]}
        reviewScreenshots={[]}
        passPosts={[]}
        promoActive={false}
        onTogglePromo={vi.fn()}
        onOpenReviewsAdmin={vi.fn()}
        onOpenGalleryAdmin={vi.fn()}
        staffUnlocked={true}
        onOpenCheckout={vi.fn()}
        onOpenConcierge={vi.fn()}
        onApplyOgFromAi={vi.fn()}
        pushPermission="default"
        onEnableWebPush={vi.fn()}
        onOpenCustomerPortal={vi.fn()}
        onOpenLegalDoc={vi.fn()}
      />
    );

    expect(screen.getAllByText(/Client Centered Coaching/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Skills for Life/i).length).toBeGreaterThanOrEqual(1);
    const sendReviewLink = screen.getByRole('link', { name: /Send Review Invite/i });
    expect(sendReviewLink).toHaveAttribute('href', expect.stringContaining('wa.me'));
    expect(screen.getByRole('button', { name: /Copy Invite/i })).toBeInTheDocument();
  });

  it('renders all 91 verified Ignite Driving Academy testimonials without Lucky Driving School labels and supports batch adding multiple reviews', () => {
    const { container } = render(
      <ReviewsSection
        settings={INITIAL_SITE_SETTINGS}
        reviews={INITIAL_GOOGLE_REVIEWS}
        reviewScreenshots={[]}
        staffUnlocked={true}
        onOpenReviewsAdmin={vi.fn()}
        onOpenConcierge={vi.fn()}
      />
    );

    expect(screen.getByText(/Published Learner Reviews \(91\)/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Lucky\s*Driving\s*School/i);
    expect(screen.getAllByText(/Kasjan Balunda/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Vishwak Senan Ganesan/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Instructor reply · Mohammed Farukh Khan/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Add Multiple Reviews & Sync Google/i })).toBeInTheDocument();

    cleanup();

    const onAddReviews = vi.fn();
    render(
      <AdminSecurityCenter
        initialTab="reviews"
        onNavigate={vi.fn()}
        onLockStaff={vi.fn()}
        staffToken="test-token"
        staffPinMode="env"
        unreadCount={0}
        onOpenNotifications={vi.fn()}
        settings={INITIAL_SITE_SETTINGS}
        onUpdateSettings={vi.fn()}
        onResetSettings={vi.fn()}
        instructors={INITIAL_INSTRUCTORS}
        onUpdateInstructors={vi.fn()}
        students={[]}
        lessons={[]}
        finances={[]}
        onAddFinance={vi.fn()}
        checklist={INITIAL_SECURITY_CHECKLIST}
        onToggleChecklist={vi.fn()}
        reviews={INITIAL_GOOGLE_REVIEWS}
        onAddReviews={onAddReviews}
        onSyncedGoogleProfile={vi.fn()}
        onDeleteReview={vi.fn()}
        reviewScreenshots={[]}
        onAddReviewScreenshots={vi.fn()}
        onDeleteReviewScreenshot={vi.fn()}
        passPosts={[]}
        onAddPassPost={vi.fn()}
        onMarkPassPlatformShared={vi.fn()}
        onDeletePassPost={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Batch row 1 learner name/i), {
      target: { value: 'Amina Patel' },
    });
    fireEvent.change(screen.getByLabelText(/Batch row 1 review quote/i), {
      target: { value: 'Passed first time at Bayton Road!' },
    });
    fireEvent.change(screen.getByLabelText(/Batch row 2 learner name/i), {
      target: { value: 'Oliver Bennett' },
    });
    fireEvent.change(screen.getByLabelText(/Batch row 2 review quote/i), {
      target: { value: 'Patient instruction around Longford Island!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Publish All Added Reviews/i }));
    expect(onAddReviews).toHaveBeenCalledTimes(1);
    expect(onAddReviews.mock.calls[0][0]).toHaveLength(2);
    expect(onAddReviews.mock.calls[0][0][0].reviewerName).toBe('Amina Patel');
    expect(onAddReviews.mock.calls[0][0][1].reviewerName).toBe('Oliver Bennett');
  });

  it('renders Nuneaton Coton Arches roundabout with valid www.google.com map embed, Street Map toggle, and clean Google Maps link', () => {
    render(<RoundaboutsGuide />);

    fireEvent.click(screen.getByRole('button', { name: /^Nuneaton$/i }));
    expect(screen.getByText(/Nuneaton Roanne Ringway \/ Coton Arches Roundabout/i)).toBeInTheDocument();

    const satFrame = screen.getByTitle(/Live satellite view of Nuneaton Roanne Ringway/i);
    expect(satFrame).toHaveAttribute('src', expect.stringContaining('https://www.google.com/maps?'));
    expect(satFrame).toHaveAttribute('src', expect.stringContaining('52.5177'));

    const mapsLink = screen.getByRole('link', { name: /Open in Google Maps/i });
    expect(mapsLink).toHaveAttribute('href', expect.stringContaining('Coton%20Arches%20Roundabout'));
    expect(mapsLink).toHaveAttribute('href', expect.stringContaining('CV11%204AQ'));

    fireEvent.click(screen.getByRole('button', { name: /Street Map/i }));
    const osmFrame = screen.getByTitle(/Interactive road map of Nuneaton Roanne Ringway/i);
    expect(osmFrame).toHaveAttribute('src', expect.stringContaining('https://www.openstreetmap.org/export/embed.html'));
  });

  it('renders all 49 attached Passed with Ignite posters (#1 to #45) in ascending sequence even if provided out of order', () => {
    const outOfOrder = [...INITIAL_PASS_POSTS].reverse();
    const { container } = render(
      <PassGallerySection
        settings={INITIAL_SITE_SETTINGS}
        posts={outOfOrder}
        staffUnlocked={false}
        onOpenGalleryAdmin={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /All \(49\)/i })).toBeInTheDocument();
    const imgs = Array.from(container.querySelectorAll('article img'));
    expect(imgs).toHaveLength(49);
    const renderedSrcs = imgs.map((img) => img.getAttribute('src'));
    expect(renderedSrcs.slice(0, 25)).toEqual([
      '/assets/aistudio/image_222f9365.png', // #1
      '/assets/aistudio/image_bb42d1fd.png', // #2
      '/assets/aistudio/image_0e78201b.png', // #3
      '/assets/aistudio/image_082c2670.png', // #3b
      '/assets/aistudio/image_988ede90.png', // #4
      '/assets/aistudio/image_3e79ce38.png', // #4b
      '/assets/aistudio/image_021b6a81.png', // #5
      '/assets/aistudio/image_6c5fce2e.png', // #6
      '/assets/aistudio/image_c15c0918.png', // #7
      '/assets/aistudio/image_9bed503e.png', // #8
      '/assets/aistudio/image_1a5a9ef1.png', // #9
      '/assets/aistudio/image_828c6da2.png', // #10
      '/assets/aistudio/image_c55ec7e8.png', // #11
      '/assets/aistudio/image_2c4477d8.png', // #11b
      '/assets/aistudio/image_d47d475e.png', // #12
      '/assets/aistudio/image_2a8528ec.png', // #13
      '/assets/aistudio/image_f2ad04aa.png', // #13b
      '/assets/aistudio/image_7f8a5755.png', // #14
      '/assets/aistudio/image_f54210ef.png', // #15
      '/assets/aistudio/image_9d4dede6.png', // #16
      '/assets/aistudio/image_246999c1.png', // #17
      '/assets/aistudio/image_ff265205.png', // #18
      '/assets/aistudio/image_35931dbd.png', // #19
      '/assets/aistudio/image_9f518a3d.png', // #20
      '/assets/aistudio/image_d1e57f08.png', // #21
    ]);
    expect(renderedSrcs.slice(25)).toEqual([
      '/assets/aistudio/image_baf5c0b2.png', // #22
      '/assets/aistudio/image_119cb46d.png', // #23
      '/assets/aistudio/image_7f51b5a9.png', // #24
      '/assets/aistudio/image_bd89dcf8.png', // #25
      '/assets/aistudio/image_ad23e24e.png', // #26
      '/assets/aistudio/image_9fc4ec8d.png', // #27
      '/assets/aistudio/image_076f8ba7.png', // #28
      '/assets/aistudio/image_e8b58f80.png', // #29
      '/assets/aistudio/image_68c9d56d.png', // #30
      '/assets/aistudio/image_03781444.png', // #31
      '/assets/aistudio/image_8f07e5e2.png', // #32
      '/assets/aistudio/image_4f5bdf4e.png', // #33
      '/assets/aistudio/image_9d288c2e.png', // #34
      '/assets/aistudio/image_b6a376d3.png', // #35
      '/assets/aistudio/image_671b461a.png', // #36
      '/assets/aistudio/image_53a0e70b.png', // #37
      '/assets/aistudio/image_fbf04923.png', // #38
      '/assets/aistudio/image_11481a97.png', // #39
      '/assets/aistudio/image_62279a5b.png', // #40
      '/assets/aistudio/image_923c3797.png', // #41
      '/assets/aistudio/image_7c8a42a6.png', // #42
      '/assets/aistudio/image_e4735e61.png', // #43
      '/assets/aistudio/image_cbccaab7.png', // #44
      '/assets/aistudio/image_b96d842a.png', // #45
    ]);
  });
});

