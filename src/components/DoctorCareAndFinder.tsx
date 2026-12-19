import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, LocateFixed, MapPin, Phone, Search, Stethoscope } from 'lucide-react';
import type { BiomarkerRecord } from '../lib/clinicalTypes.ts';
import {
  BROWSABLE_DOCTOR_SPECIALTIES,
  DOCTOR_SPECIALTY_CATALOG,
  getSurgeonGuidanceNote,
  recommendDoctorSpecialties,
  type DoctorSpecialtyId,
  type DoctorSpecialtyOption,
} from '../lib/doctorRecommendations.ts';
import { renderTierIndicator } from './IntakeAndTracePanel.tsx';

interface DoctorCareAndFinderProps {
  biomarkers: BiomarkerRecord[];
  symptoms: string[];
}

interface NearbyDoctorPlace {
  id: string;
  name: string;
  address: string;
  position: { lat: number; lng: number };
  rating?: number;
  userRatingCount?: number;
  isOpenNow?: boolean;
  googleMapsURI?: string;
  phoneNumber?: string;
}

const QUICK_CITY_PRESETS = [
  'Connaught Place, New Delhi',
  'Indiranagar, Bengaluru',
  'Bandra West, Mumbai',
  'Banjara Hills, Hyderabad',
  'Midtown Manhattan, New York',
];

const DEFAULT_MAP_CENTER = { lat: 28.6315, lng: 77.2167 }; // Connaught Place, New Delhi

function extractLatLngLiteral(
  loc: google.maps.LatLng | google.maps.LatLngLiteral | null | undefined,
): { lat: number; lng: number } | null {
  if (!loc) return null;
  if (typeof (loc as google.maps.LatLng).lat === 'function') {
    const gLoc = loc as google.maps.LatLng;
    return { lat: gLoc.lat(), lng: gLoc.lng() };
  }
  const lit = loc as google.maps.LatLngLiteral;
  if (typeof lit.lat === 'number' && typeof lit.lng === 'number') {
    return { lat: lit.lat, lng: lit.lng };
  }
  return null;
}

function DoctorMarkerItem({
  place,
  rankIndex,
  isSelected,
  onSelect,
  onCloseInfo,
}: {
  place: NearbyDoctorPlace;
  rankIndex: number;
  isSelected: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, markerInstance] = useAdvancedMarkerRef();
  const isTopRated = rankIndex === 0;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.position}
        title={`${rankIndex + 1}. ${place.name}`}
        onClick={onSelect}
      >
        <Pin
          background={isSelected ? '#1D4ED8' : isTopRated ? '#059669' : '#DC2626'}
          borderColor={isSelected ? '#1E3A8A' : isTopRated ? '#065F46' : '#991B1B'}
          glyphColor="#FFFFFF"
          glyphText={String(rankIndex + 1)}
          scale={isSelected ? 1.18 : 1.05}
        />
      </AdvancedMarker>

      {isSelected && markerInstance && (
        <InfoWindow anchor={markerInstance} maxWidth={270} onCloseClick={onCloseInfo}>
          <div className="text-slate-900 space-y-1 p-0.5">
            <div className="text-sm font-bold leading-snug">{place.name}</div>
            {typeof place.rating === 'number' && (
              <div className="text-xs text-slate-700 tabular-nums">
                ★ {place.rating.toFixed(1)}
                {typeof place.userRatingCount === 'number'
                  ? ` (${place.userRatingCount} reviews)`
                  : ''}
                {rankIndex === 0 ? ' · Top Rated Nearby' : ''}
              </div>
            )}
            <div className="text-xs text-slate-600 leading-snug">{place.address}</div>
            {place.googleMapsURI && (
              <a
                href={place.googleMapsURI}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline pt-1"
              >
                Open in Google Maps
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function LivePlacesMapAndResults({
  specialty,
  searchMode,
  submittedLocation,
  userCoords,
}: {
  specialty: DoctorSpecialtyOption;
  searchMode: 'city' | 'gps';
  submittedLocation: string;
  userCoords: { lat: number; lng: number } | null;
}) {
  const placesLib = useMapsLibrary('places');
  const coreLib = useMapsLibrary('core');
  const map = useMap();

  const [places, setPlaces] = useState<NearbyDoctorPlace[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [manualRetryCount, setManualRetryCount] = useState<number>(0);

  // Strict anti-loop request deduplication & sequencing refs (primitive keys only)
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<NearbyDoctorPlace[]> } | null>(null);
  const requestIdRef = useRef<number>(0);

  const coordsKey = userCoords
    ? `${userCoords.lat.toFixed(4)},${userCoords.lng.toFixed(4)}`
    : 'none';
  const normalizedCity = submittedLocation.trim();
  const requestKey = `${specialty.id}|${searchMode}|${normalizedCity.toLowerCase()}|${coordsKey}|r${manualRetryCount}`;

  useEffect(() => {
    if (!placesLib) return;
    if (searchMode === 'city' && normalizedCity.length === 0) return;
    if (searchMode === 'gps' && !userCoords) return;

    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    const currentReqId = ++requestIdRef.current;
    setIsLoading(true);
    setSearchError(null);

    const runSearch = async (): Promise<NearbyDoctorPlace[]> => {
      // Strictly generic specialty + location query (never send user PII or blood values per GMP AUP)
      const textQuery =
        searchMode === 'gps'
          ? `${specialty.searchQueryTerm}`
          : `${specialty.searchQueryTerm} in ${normalizedCity}`;

      const request: google.maps.places.SearchByTextRequest = {
        textQuery,
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'rating',
          'userRatingCount',
          'businessStatus',
          'googleMapsURI',
          'nationalPhoneNumber',
        ],
        maxResultCount: 8,
        ...(searchMode === 'gps' && userCoords
          ? {
              locationBias: {
                center: { lat: userCoords.lat, lng: userCoords.lng },
                radius: 7500,
              },
            }
          : {}),
      };

      const response = await placesLib.Place.searchByText(request);
      const rawList = response?.places ?? [];

      const parsed: NearbyDoctorPlace[] = [];
      for (const p of rawList) {
        const pos = extractLatLngLiteral(p.location);
        if (!pos || !p.id || !p.displayName) continue;

        const openStatus =
          p.businessStatus === 'OPERATIONAL'
            ? true
            : p.businessStatus === 'CLOSED_TEMPORARILY' || p.businessStatus === 'CLOSED_PERMANENTLY'
              ? false
              : undefined;

        parsed.push({
          id: p.id,
          name: p.displayName,
          address: p.formattedAddress || 'Address available on Google Maps',
          position: pos,
          rating: typeof p.rating === 'number' ? p.rating : undefined,
          userRatingCount:
            typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
          isOpenNow: openStatus,
          googleMapsURI: p.googleMapsURI || undefined,
          phoneNumber: p.nationalPhoneNumber || undefined,
        });
      }

      // Rank top-rated clinics with strong review volume first
      parsed.sort((a, b) => {
        const scoreA = (a.rating ?? 0) * Math.log10((a.userRatingCount ?? 1) + 10);
        const scoreB = (b.rating ?? 0) * Math.log10((b.userRatingCount ?? 1) + 10);
        return scoreB - scoreA;
      });

      return parsed;
    };

    let activePromise: Promise<NearbyDoctorPlace[]>;
    if (inFlightRef.current && inFlightRef.current.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      activePromise = runSearch();
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((sortedPlaces) => {
        if (cancelled || currentReqId !== requestIdRef.current) return;
        lastFetchedKeyRef.current = requestKey;
        setPlaces(sortedPlaces);
        setSelectedPlaceId(sortedPlaces[0]?.id ?? null);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled || currentReqId !== requestIdRef.current) return;
        // Keep lastFetchedKeyRef latched so failed/quota requests never auto-retry in a loop
        lastFetchedKeyRef.current = requestKey;
        console.error('Places search error:', err);
        setPlaces([]);
        setSelectedPlaceId(null);
        setSearchError(
          'Unable to load nearby doctors right now. Please check your location query, network connection, or API key permissions.',
        );
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, requestKey, searchMode, normalizedCity, coordsKey]);

  // Reposition map viewport cleanly when resolved doctor markers change
  useEffect(() => {
    if (!map || !coreLib || places.length === 0) return;
    if (places.length === 1) {
      map.setCenter(places[0].position);
      map.setZoom(14);
      return;
    }
    const bounds = new coreLib.LatLngBounds();
    for (const p of places) {
      bounds.extend(p.position);
    }
    if (searchMode === 'gps' && userCoords) {
      bounds.extend(userCoords);
    }
    map.fitBounds(bounds, 48);
  }, [map, coreLib, places, searchMode, userCoords]);

  const handleSelectDoctorCard = useCallback(
    (place: NearbyDoctorPlace) => {
      setSelectedPlaceId(place.id);
      if (map) {
        map.panTo(place.position);
      }
    },
    [map],
  );

  const handleManualRetry = () => {
    lastFetchedKeyRef.current = null;
    setManualRetryCount((c) => c + 1);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start mt-4">
      {/* Left: Ranked Best Nearby Doctors List */}
      <div className="lg:col-span-6 space-y-3">
        {isLoading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Searching nearby doctors">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : searchError ? (
          <div
            role="alert"
            className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/40 text-sm text-rose-900 dark:text-rose-200 space-y-2.5"
          >
            <p>{searchError}</p>
            <button
              type="button"
              onClick={handleManualRetry}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Try Search Again
            </button>
          </div>
        ) : places.length === 0 ? (
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-sm text-slate-700 dark:text-slate-300">
            No {specialty.shortLabel} clinics matched that exact search area. Try entering a broader
            city or neighborhood name above.
          </div>
        ) : (
          <div
            data-testid="nearby-doctors-list"
            className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900/40 max-h-[410px] overflow-y-auto"
          >
            {places.map((doc, idx) => {
              const isSelected = doc.id === selectedPlaceId;
              const isTopChoice = idx === 0 && (doc.rating ?? 0) >= 4.0;
              return (
                <div
                  key={doc.id}
                  className={`p-4 transition-colors ${
                    isSelected
                      ? 'bg-blue-50/80 dark:bg-blue-950/45'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectDoctorCard(doc)}
                      className="text-left flex-1 min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                          0{idx + 1}. {specialty.shortLabel}
                        </span>
                        {isTopChoice && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Highest Rated Nearby
                            </span>
                          </>
                        )}
                        {typeof doc.isOpenNow === 'boolean' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                doc.isOpenNow
                                  ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {doc.isOpenNow ? 'Active clinic' : 'Temporarily closed'}
                            </span>
                          </>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 leading-snug">
                        {doc.name}
                      </h4>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        {typeof doc.rating === 'number' ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            ★ {doc.rating.toFixed(1)} / 5.0
                          </span>
                        ) : (
                          <span className="text-slate-500">No rating listed yet</span>
                        )}
                        {typeof doc.userRatingCount === 'number' && (
                          <>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {doc.userRatingCount.toLocaleString()} patient reviews
                            </span>
                          </>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {doc.address}
                      </p>
                    </button>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      {doc.googleMapsURI && (
                        <a
                          href={doc.googleMapsURI}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${doc.name} on Google Maps`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Directions
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {doc.phoneNumber && (
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <Phone className="w-3 h-3" aria-hidden="true" />
                          {doc.phoneNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Interactive Google Map with Explicit Container Height (CF2) & DEMO_MAP_ID (CF9) */}
      <div className="lg:col-span-6">
        <div
          data-testid="doctor-google-map"
          className="h-[410px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900"
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={userCoords ?? DEFAULT_MAP_CENTER}
            defaultZoom={12}
            gestureHandling="cooperative"
            mapTypeControl={false}
            streetViewControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            className="w-full h-full"
          >
            {searchMode === 'gps' && userCoords && (
              <AdvancedMarker position={userCoords} title="Your current location">
                <Pin
                  background="#2563EB"
                  borderColor="#1E3A8A"
                  glyphColor="#FFFFFF"
                  glyphText="You"
                />
              </AdvancedMarker>
            )}

            {places.map((place, idx) => (
              <DoctorMarkerItem
                key={place.id}
                place={place}
                rankIndex={idx}
                isSelected={place.id === selectedPlaceId}
                onSelect={() => setSelectedPlaceId(place.id)}
                onCloseInfo={() => setSelectedPlaceId(null)}
              />
            ))}
          </GoogleMap>
        </div>
      </div>
    </div>
  );
}

export function DoctorCareAndFinder({ biomarkers, symptoms }: DoctorCareAndFinderProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const recommendations = useMemo(
    () => recommendDoctorSpecialties(biomarkers, symptoms),
    [biomarkers, symptoms],
  );
  const surgeonNote = useMemo(() => getSurgeonGuidanceNote(biomarkers), [biomarkers]);

  // Default to the highest-priority specialist beyond General Physician when a specific organ marker needs consult, else General Physician
  const defaultSpecialtyId: DoctorSpecialtyId = useMemo(() => {
    const urgentSpecialist = recommendations.find(
      (r) => r.id !== 'general_physician' && r.tier === 'doctor_consult',
    );
    return urgentSpecialist ? urgentSpecialist.id : recommendations[0]?.id || 'general_physician';
  }, [recommendations]);

  const [selectedSpecialtyId, setSelectedSpecialtyId] =
    useState<DoctorSpecialtyId>(defaultSpecialtyId);

  useEffect(() => {
    setSelectedSpecialtyId(defaultSpecialtyId);
  }, [defaultSpecialtyId]);

  const [locationInput, setLocationInput] = useState<string>('Connaught Place, New Delhi');
  const [submittedLocation, setSubmittedLocation] = useState<string>('Connaught Place, New Delhi');
  const [searchMode, setSearchMode] = useState<'city' | 'gps'>('city');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatusMessage, setGeoStatusMessage] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState<boolean>(false);

  const activeSpecialtyOption =
    DOCTOR_SPECIALTY_CATALOG[selectedSpecialtyId] || DOCTOR_SPECIALTY_CATALOG.general_physician;

  const handleUseMyLocation = () => {
    setGeoStatusMessage(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatusMessage(
        'Browser GPS is unavailable in this window—enter your neighborhood or city in the search box instead.',
      );
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserCoords(coords);
        setSearchMode('gps');
        setGeoStatusMessage('Showing top-rated doctors near your live GPS location.');
      },
      () => {
        setIsLocating(false);
        setGeoStatusMessage(
          'Location permission was declined or unavailable—type your city, area, or pincode below to find nearby doctors.',
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 },
    );
  };

  const handleLocationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationInput.trim()) return;
    setGeoStatusMessage(null);
    setSearchMode('city');
    setSubmittedLocation(locationInput.trim());
  };

  const handleQuickCitySelect = (city: string) => {
    setLocationInput(city);
    setSubmittedLocation(city);
    setSearchMode('city');
    setGeoStatusMessage(null);
  };

  const scrollToFinderMap = (specialtyId: DoctorSpecialtyId) => {
    setSelectedSpecialtyId(specialtyId);
    const el = document.getElementById('nearby-doctor-map-anchor');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <section
      id="doctor-care-section"
      aria-labelledby="doctor-care-heading"
      className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs p-5 sm:p-6 space-y-6"
    >
      {/* Part 1: Plain-English Specialist Guide ("Which Kind of Doctor Should You Visit?") */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400">
              <Stethoscope className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Personalized Doctor & Specialist Guide</span>
            </div>
            <h2
              id="doctor-care-heading"
              className="text-lg font-bold text-slate-900 dark:text-white mt-0.5"
            >
              Which Kind of Doctor Should You Visit for These Results?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Matched directly to your out-of-range blood tests and daily symptoms—tap any specialist
              to find top-rated doctors near you.
            </p>
          </div>
        </div>

        {/* Recommended Specialists List (Clean Hairline Dividers, Zero Pill Sandwiches) */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {recommendations.map((rec, idx) => {
            const isSelectedOnMap = selectedSpecialtyId === rec.id;
            return (
              <div
                key={rec.id}
                className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4"
              >
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      0{idx + 1}. {rec.urgency}
                    </span>
                    <span aria-hidden="true">·</span>
                    {renderTierIndicator(rec.tier)}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {rec.fullTitle}
                  </h3>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {rec.whyVisit}
                  </p>

                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <strong className="font-semibold text-slate-700 dark:text-slate-300">
                      Checked because of:{' '}
                    </strong>
                    {rec.triggeredBy.join(' · ')}
                  </div>
                </div>

                <div className="shrink-0 sm:pt-2">
                  <button
                    type="button"
                    aria-pressed={isSelectedOnMap}
                    onClick={() => scrollToFinderMap(rec.id)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelectedOnMap
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isSelectedOnMap
                      ? `Showing ${rec.shortLabel} Map Below`
                      : `Find Best ${rec.shortLabel} Nearby`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Helpful Plain-English Note About Surgeons vs Physicians */}
        <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 leading-relaxed">
          <strong className="font-semibold text-slate-800 dark:text-slate-200">
            Do I need an Orthopedic or General Surgeon?{' '}
          </strong>
          {surgeonNote}
        </p>
      </div>

      {/* Part 2: Live Nearby Best Doctor Finder & Interactive Google Map */}
      <div
        id="nearby-doctor-map-anchor"
        className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Best-Rated {activeSpecialtyOption.shortLabel} Doctors Near Your Location
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {searchMode === 'gps'
                ? 'Sorted by patient ratings & reviews around your current GPS coordinates'
                : `Sorted by patient ratings & reviews near ${submittedLocation}`}
            </p>
          </div>

          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={isLocating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            {isLocating ? 'Detecting Location...' : 'Use My Current Location'}
          </button>
        </div>

        {/* Specialty Filter Tabs (Includes General Physician, Endocrinologist, Orthopedic, Cardiologist, Liver/Gastro, General Surgeon, etc.) */}
        <div
          role="group"
          aria-label="Filter nearby doctors by medical specialty"
          className="flex items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-900 rounded-xl overflow-x-auto"
        >
          {BROWSABLE_DOCTOR_SPECIALTIES.map((spec) => {
            const active = selectedSpecialtyId === spec.id;
            return (
              <button
                key={spec.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedSpecialtyId(spec.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {spec.shortLabel}
              </button>
            );
          })}
        </div>

        {/* City / Neighborhood Search Bar + Quick Area Buttons */}
        <div className="space-y-2">
          <form onSubmit={handleLocationSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <label htmlFor="doctor-location-input" className="sr-only">
                Enter your neighborhood, city, or pincode
              </label>
              <MapPin
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="doctor-location-input"
                type="text"
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                placeholder="Enter your area, city, or pincode (e.g., Indiranagar, Bengaluru or New Delhi)..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-white bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300/80 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              Search Area
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>Quick areas:</span>
            {QUICK_CITY_PRESETS.map((city) => {
              const isCurrent = searchMode === 'city' && submittedLocation === city;
              return (
                <button
                  key={city}
                  type="button"
                  onClick={() => handleQuickCitySelect(city)}
                  className={`px-2 py-0.5 rounded border transition-colors whitespace-nowrap cursor-pointer ${
                    isCurrent
                      ? 'border-blue-600 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 font-medium'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {city.split(',')[0]}
                </button>
              );
            })}
          </div>

          {geoStatusMessage && (
            <p role="status" className="text-xs text-blue-700 dark:text-blue-300">
              {geoStatusMessage}
            </p>
          )}
        </div>

        {/* Live Google Maps & Places API (New) Results */}
        {!apiKey ? (
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200">
            Nearby doctor map requires <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code>{' '}
            to be configured in your environment settings.
          </div>
        ) : (
          <APIProvider apiKey={apiKey} libraries={['places', 'marker', 'core']}>
            <LivePlacesMapAndResults
              specialty={activeSpecialtyOption}
              searchMode={searchMode}
              submittedLocation={submittedLocation}
              userCoords={userCoords}
            />
          </APIProvider>
        )}

        {/* Quiet End-User Terms & Non-Endorsement Disclaimer (per GMP Compliance Review Step 3.4) */}
        <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
          Live clinic ratings and addresses are provided in real time by Google Maps Platform (no
          patient health data is shared with Google Maps). Subject to the{' '}
          <a
            href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-slate-800 dark:hover:text-slate-200"
          >
            Google Maps End User Additional Terms
          </a>{' '}
          and{' '}
          <a
            href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-slate-800 dark:hover:text-slate-200"
          >
            Google Privacy Policy
          </a>
          .
        </p>
      </div>
    </section>
  );
}
