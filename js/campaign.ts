// Which campaign this page runs (S0012 01): the normal one or Christmas Kosice. It is decided when the page loads, like the Christmas theme:
// a switch writes the choice to sessionStorage and reloads. Pure rules are in js/core/xmas-campaign.ts.
import { CAMPAIGN_KEY, CAMPAIGN_GO_KEY, campaignOf, type CampaignId } from './core/xmas-campaign.js';

const ss = (): Storage | null => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } };
const get = (k: string): string | null => { try { return ss()?.getItem(k) ?? null; } catch { return null; } };

/** The campaign of this page (fixed until the next reload). */
export const campaign: CampaignId = (() => {
  // ?campaign=xmas for the browser checks and for links
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('campaign') : null;
  return campaignOf(q ?? get(CAMPAIGN_KEY));
})();
export const inXmasCampaign = (): boolean => campaign === 'xmas';

/** Switch the campaign and reload; the page opens on the plot map of Kosice (`go`). */
export function switchCampaign(to: CampaignId, go = true): void {
  try { if (to === 'xmas') ss()?.setItem(CAMPAIGN_KEY, 'xmas'); else ss()?.removeItem(CAMPAIGN_KEY); if (go) ss()?.setItem(CAMPAIGN_GO_KEY, '1'); } catch { /* storage blocked: the switch does not stick */ }
  if (typeof location !== 'undefined') {
    const u = new URL(location.href); u.searchParams.delete('campaign'); location.replace(u.toString());   // the URL flag would beat the stored choice
  }
}
/** True once after a switch: the page should open the plot map. */
export function takeGo(): boolean { const v = get(CAMPAIGN_GO_KEY); try { ss()?.removeItem(CAMPAIGN_GO_KEY); } catch { /* ignore */ } return v === '1'; }
