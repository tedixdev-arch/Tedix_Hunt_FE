import { useEffect, useState } from 'react'
import { UNSPECIFIED_REGION, geographyApi, loadRegionCities, type Country, type GeographicCity, type Region } from '../../services/api/geography'
import { levelLabels, locationLabels as L } from '../location/locationLabels'

/** Scope by place name: Hunts keep their country, region and city as names, and prize matching compares names. */
export interface PlaceScope { country: string; region: string; city: string }

const same = (a: string, b: string) => a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0

/**
 * Country → County/Region → City dropdowns from the geographic catalog (the same lists as Create Content and Hunt
 * setup). Every level is optional: leaving one at "Any" scopes the prize to the whole level above. A saved name that is
 * no longer in the catalog stays selectable so editing never drops it silently.
 */
export function PrizeScopeGeography({ value, onChange, selectClassName }: { value: PlaceScope; onChange: (v: PlaceScope) => void; selectClassName: string }) {
  const [countries, setCountries] = useState<Country[]>([]), [regions, setRegions] = useState<Region[]>([]), [cities, setCities] = useState<GeographicCity[]>([])
  const [regionLabel, setRegionLabel] = useState('')
  const [loadingRegions, setLoadingRegions] = useState(false), [loadingCities, setLoadingCities] = useState(false)
  const [error, setError] = useState(''), [retry, setRetry] = useState(0)
  const country = countries.find(c => same(c.displayName, value.country) || same(c.code, value.country))
  const region = regions.find(r => same(r.displayName, value.region))
  const labels = levelLabels(country ? regionLabel : '')

  useEffect(() => {
    let live = true
    geographyApi.countries().then(r => { if (live) setCountries(r.countries) }).catch(() => { if (live) setError('Countries unavailable.') })
    return () => { live = false }
  }, [retry])
  useEffect(() => {
    let live = true
    setRegions([]); setRegionLabel('')
    if (!country) return
    setLoadingRegions(true)
    void (async () => {
      const all: Region[] = []
      let after: string | undefined
      do {
        const page = await geographyApi.regions(country.code, after)
        if (live && page.regionLabel) setRegionLabel(page.regionLabel)
        all.push(...page.regions.filter(r => r.countryCode === country.code && r.admin1Code && r.admin1Code !== '00' && r.admin1Code !== UNSPECIFIED_REGION && (r.labelStatus ?? 'resolved') === 'resolved'))
        after = page.nextAfter ?? undefined
      } while (after && live)
      if (live) setRegions(all.sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })))
    })().catch(() => { if (live) setError('Regions unavailable.') }).finally(() => { if (live) setLoadingRegions(false) })
    return () => { live = false }
  }, [country?.code, retry]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true
    setCities([])
    if (!country || !region) return
    setLoadingCities(true)
    loadRegionCities(geographyApi, country.code, region.admin1Code, () => live)
      .then(list => { if (live) setCities(list.filter((c, i) => list.findIndex(o => same(o.name, c.name)) === i)) })
      .catch(() => { if (live) setError('Cities unavailable.') })
      .finally(() => { if (live) setLoadingCities(false) })
    return () => { live = false }
  }, [country?.code, region?.admin1Code, retry]) // eslint-disable-line react-hooks/exhaustive-deps

  const savedCountry = value.country && !country && countries.length > 0
  const savedRegion = value.region && !region && !loadingRegions
  const savedCity = value.city && !loadingCities && !cities.some(c => same(c.name, value.city))
  return <>
    <label className="text-xs font-semibold text-slate-600">{L.country}<select aria-label="Prize country" className={selectClassName} value={country?.displayName ?? value.country}
      onChange={e => onChange({ country: e.target.value, region: '', city: '' })}>
      <option value="">Any country</option>
      {(savedCountry || (value.country && !countries.length)) && <option value={value.country}>{value.country}</option>}
      {countries.map(c => <option key={c.code} value={c.displayName}>{c.displayName}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600">{labels.region}<select aria-label="Prize county or region" className={selectClassName} value={region?.displayName ?? value.region}
      disabled={!value.country || loadingRegions} onChange={e => onChange({ ...value, region: e.target.value, city: '' })}>
      <option value="">{loadingRegions ? 'Loading…' : value.country ? `Any ${labels.region.toLowerCase()}` : 'Choose a country first'}</option>
      {savedRegion && <option value={value.region}>{value.region}</option>}
      {regions.map(r => <option key={r.admin1Code} value={r.displayName}>{r.displayName}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600">{L.city}<select aria-label="Prize city" className={selectClassName} value={cities.find(c => same(c.name, value.city))?.name ?? value.city}
      disabled={!value.region || loadingCities} onChange={e => onChange({ ...value, city: e.target.value })}>
      <option value="">{loadingCities ? 'Loading cities…' : value.region ? 'Any city' : `Choose a ${labels.region.toLowerCase()} first`}</option>
      {savedCity && <option value={value.city}>{value.city}</option>}
      {cities.map(c => <option key={c.localityId ?? c.geographicId ?? c.name} value={c.name}>{c.name}</option>)}</select></label>
    {error && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{error} <button type="button" className="font-bold underline" onClick={() => { setError(''); setRetry(r => r + 1) }}>Retry</button></p>}
  </>
}
