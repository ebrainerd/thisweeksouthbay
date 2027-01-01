import pagesData from '../data/search-pages-jan-2027.json';

export type SnapshotEvent = {
  id: string;
  name: string;
  venue: string;
  city: string;
  city_short: string;
  date: string;
  time: string | null;
  price: string | null;
  source_url: string;
  has_site_event_page: boolean;
  event_path: string | null;
  link: string;
  nearby: boolean;
  status?: 'cancelled';
};

export type SearchDay = {
  date: string;
  label: string;
  anchor: string;
  event_ids: string[];
};

export type SearchInternalLink = {
  href: string;
  label: string;
  type: string;
};

export type NearbySection = {
  heading: string;
  intro: string;
  event_ids: string[];
};

export type SearchFaq = {
  question: string;
  answer: string;
  source_urls?: string[];
};

export type SearchNotice = {
  text: string;
  href: string;
};

export type SearchPage = {
  slug: string;
  title: string;
  meta: string;
  h1: string;
  intro: string;
  notice?: SearchNotice;
  start_date: string;
  end_date: string;
  date_label: string;
  days: SearchDay[];
  events: SnapshotEvent[];
  faq: SearchFaq[];
  internal_links: SearchInternalLink[];
  nearby_section?: NearbySection;
};

type SearchPagesFile = {
  pages: SearchPage[];
};

const data = pagesData as SearchPagesFile;

const SHORT_LABELS: Record<string, string> = {
  '/new-years-day-south-bay': "New Year's Day 2027",
  '/south-bay-weekend-jan-1-3-2027': 'South Bay weekend, Jan 1-3',
  '/south-bay-weekend-jan-8-10-2027': 'South Bay weekend, Jan 8-10',
  '/south-bay-weekend-jan-15-18-2027': 'South Bay weekend, Jan 15-18',
  '/mlk-weekend-south-bay': 'MLK weekend 2027',
  '/south-bay-weekend-jan-22-24-2027': 'South Bay weekend, Jan 22-24',
  '/south-bay-weekend-jan-29-31-2027': 'South Bay weekend, Jan 29-31',
};

const WEEK_OVERLAP: Record<string, string[]> = {
  '2026-12-28': ['/new-years-day-south-bay', '/south-bay-weekend-jan-1-3-2027'],
  '2027-01-04': ['/south-bay-weekend-jan-8-10-2027'],
  '2027-01-11': ['/south-bay-weekend-jan-15-18-2027', '/mlk-weekend-south-bay'],
  '2027-01-18': ['/south-bay-weekend-jan-15-18-2027', '/south-bay-weekend-jan-22-24-2027'],
  '2027-01-25': ['/south-bay-weekend-jan-29-31-2027'],
};

export type SearchPageLink = {
  href: string;
  label: string;
};

export function searchPages(): SearchPage[] {
  return data.pages;
}

export function searchPageSlugs(): string[] {
  return data.pages.map((page) => page.slug);
}

export function getSearchPage(slug: string): SearchPage | undefined {
  return data.pages.find((page) => page.slug === slug);
}

export function shortSearchLabel(slug: string): string {
  return SHORT_LABELS[slug] ?? slug.replace(/^\//, '');
}

export function allJanuaryLinks(): SearchPageLink[] {
  return data.pages.map((page) => ({
    href: page.slug,
    label: shortSearchLabel(page.slug),
  }));
}

export function januaryLinksForWeek(weekStart: string): SearchPageLink[] {
  const slugs = WEEK_OVERLAP[weekStart] ?? [];
  return slugs.map((slug) => ({
    href: slug,
    label: shortSearchLabel(slug),
  }));
}

export function eventsById(page: SearchPage): Map<string, SnapshotEvent> {
  return new Map(page.events.map((event) => [event.id, event]));
}

export function eventsForDay(page: SearchPage, day: SearchDay): SnapshotEvent[] {
  const map = eventsById(page);
  return day.event_ids.map((id) => {
    const event = map.get(id);
    if (!event) {
      throw new Error(`Missing snapshot event ${id} on ${page.slug}`);
    }
    return event;
  });
}

export function nearbyGroups(page: SearchPage): { date: string; label: string; events: SnapshotEvent[] }[] {
  const nearby = page.nearby_section;
  if (!nearby) return [];
  const map = eventsById(page);
  const groups = new Map<string, SnapshotEvent[]>();
  for (const id of nearby.event_ids) {
    const event = map.get(id);
    if (!event) {
      throw new Error(`Missing nearby snapshot event ${id} on ${page.slug}`);
    }
    const list = groups.get(event.date) ?? [];
    list.push(event);
    groups.set(event.date, list);
  }
  return [...groups.entries()].map(([date, events]) => ({
    date,
    label: page.days.find((day) => day.date === date)?.label ?? date,
    events,
  }));
}

export function pageTouchesCity(page: SearchPage, city: string, label: string): boolean {
  return page.events.some((event) => {
    if (event.nearby) return false;
    return event.city === city || event.city === label || event.city_short === city;
  });
}

export function januaryLinksForCity(city: string, label: string): SearchPageLink[] {
  return data.pages
    .filter((page) => pageTouchesCity(page, city, label))
    .map((page) => ({
      href: page.slug,
      label: shortSearchLabel(page.slug),
    }));
}
