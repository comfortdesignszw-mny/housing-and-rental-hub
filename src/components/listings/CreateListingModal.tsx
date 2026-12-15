import React, { useState, useRef, useEffect } from 'react';
import {
  Property,
  PropertyType,
  AvailabilityStatus,
  RentBasis,
  ListingCategory,
  SalePaymentType,
  LandSizeUnit,
  VehicleDetails,
} from '../../types';
import {
  ZIMBABWE_PROVINCES,
  getCitiesByProvince,
  getSuburbsByCity,
} from '../../data/zimbabweLocations';
import { compressImage } from '../../services/imageCompression';
import { db } from '../../db/db';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { offlineSyncService } from '../../services/offlineSync';
import { firebaseSyncService } from '../../services/firebaseSync';
import {
  stripPlaceholderPhotos,
  getDefaultPlaceholderForPropertyType,
} from '../../utils/listingImages';
import {
  X,
  Upload,
  CheckCircle2,
  AlertCircle,
  Home,
  Tag,
  ShieldAlert,
  Plus,
  Sparkles,
  Car,
  Maximize2,
  Gauge,
  RefreshCw,
  Trash2,
  Star,
  ArrowLeft,
  ArrowRight,
  Briefcase,
} from 'lucide-react';

interface CreateListingModalProps {
  propertyToEdit?: Property | null;
  initialFocusPhotos?: boolean;
  onClose: () => void;
  onCreated: (property: Property) => void;
}

export const CreateListingModal: React.FC<CreateListingModalProps> = ({
  propertyToEdit,
  initialFocusPhotos = false,
  onClose,
  onCreated,
}) => {
  const { currentUser, isGuest } = useAuth();
  const photosSectionRef = useRef<HTMLDivElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const replacePhotoIndexRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialFocusPhotos && photosSectionRef.current) {
      const timer = setTimeout(() => {
        photosSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [initialFocusPhotos]);

  const isEdit = !!propertyToEdit;

  // Let the user choose after clicking "Add Property Listings" whether they are creating a listing for sale or a rental property
  const [categoryChosen, setCategoryChosen] = useState<boolean>(isEdit);

  // Category: Rental or For Sale (Requirement 2)
  const [listingCategory, setListingCategory] = useState<ListingCategory>(
    propertyToEdit?.listingCategory || 'rental'
  );

  const [name, setName] = useState(propertyToEdit?.name || '');
  const [propertyType, setPropertyType] = useState<PropertyType>(
    propertyToEdit?.propertyType || 'House'
  );
  const [roomsAvailable, setRoomsAvailable] = useState<number>(
    propertyToEdit?.roomsAvailable || 1
  );

  // Rental specific pricing
  const [rentUsd, setRentUsd] = useState<number>(propertyToEdit?.rentUsd || 350);
  const [rentBasis, setRentBasis] = useState<RentBasis>(
    propertyToEdit?.rentBasis || 'per month'
  );
  const [depositUsd, setDepositUsd] = useState<number>(
    propertyToEdit?.depositUsd || 350
  );

  // Sale specific pricing
  const [askingPriceUsd, setAskingPriceUsd] = useState<number>(
    propertyToEdit?.askingPriceUsd ||
      (propertyToEdit?.listingCategory === 'sale' ? propertyToEdit.rentUsd : 55000)
  );
  const [paymentType, setPaymentType] = useState<SalePaymentType>(
    propertyToEdit?.paymentType || 'Once off payment'
  );

  // Agent Fee fields (Requirement 3)
  const isUserAgent = currentUser?.role === 'agent' || currentUser?.role === 'property_manager';
  const [isAgentListing, setIsAgentListing] = useState<boolean>(
    propertyToEdit?.isAgentListing ?? isUserAgent
  );
  const [agentFeeUsd, setAgentFeeUsd] = useState<number>(
    propertyToEdit?.agentFeeUsd || 0
  );

  const [selectedProvince, setSelectedProvince] = useState<string>(
    propertyToEdit?.province || 'Harare'
  );
  const [selectedCity, setSelectedCity] = useState<string>(
    propertyToEdit?.city || 'Harare'
  );
  const [selectedSuburb, setSelectedSuburb] = useState<string>(
    propertyToEdit?.suburb || 'Avondale'
  );
  const [customSuburb, setCustomSuburb] = useState<string>('');
  const [address, setAddress] = useState<string>(propertyToEdit?.address || '');
  const [bedrooms, setBedrooms] = useState<number>(propertyToEdit?.bedrooms ?? 3);
  const [bathrooms, setBathrooms] = useState<number>(propertyToEdit?.bathrooms ?? 2);

  // Land specific fields
  const [landSize, setLandSize] = useState<string>(
    propertyToEdit?.landSize !== undefined ? String(propertyToEdit.landSize) : ''
  );
  const [landSizeUnit, setLandSizeUnit] = useState<LandSizeUnit>(
    propertyToEdit?.landSizeUnit || 'm²'
  );

  // Vehicle specific fields
  const presetVehicleTypes = [
    'Sedan',
    'SUV',
    'Hatchback',
    'Pickup / Bakkie',
    'Truck',
    'Van / Kombi',
    'Minibus / Bus',
    'Motorcycle',
    'Trailer',
    'Tractor / Machinery',
  ];
  const vehicleConditionOptions = [
    'Brand New',
    'Foreign Used (Ex-Japan)',
    'Locally Used',
    'Excellent',
    'Good',
    'Fair / Needs Repair',
  ];
  const [vehicleType, setVehicleType] = useState<string>(() => {
    const existingType = propertyToEdit?.vehicleDetails?.vehicleType;
    if (!existingType) return 'Sedan';
    return presetVehicleTypes.includes(existingType) ? existingType : 'Other';
  });
  const [customVehicleType, setCustomVehicleType] = useState<string>(() => {
    const existingType = propertyToEdit?.vehicleDetails?.vehicleType;
    if (!existingType) return '';
    return presetVehicleTypes.includes(existingType) ? '' : existingType;
  });
  const [vehicleMakeModel, setVehicleMakeModel] = useState<string>(
    propertyToEdit?.vehicleDetails?.makeModel || ''
  );
  const [vehicleColour, setVehicleColour] = useState<string>(
    propertyToEdit?.vehicleDetails?.colour || ''
  );
  const [vehicleCondition, setVehicleCondition] = useState<string>(
    propertyToEdit?.vehicleDetails?.condition || 'Foreign Used (Ex-Japan)'
  );
  const [vehicleMileage, setVehicleMileage] = useState<string>(
    propertyToEdit?.vehicleDetails?.mileage || ''
  );
  const [vehicleFuelGauge, setVehicleFuelGauge] = useState<string>(
    propertyToEdit?.vehicleDetails?.fuelGauge || ''
  );

  const [availability, setAvailability] = useState<AvailabilityStatus>(
    propertyToEdit?.availability || 'Immediate'
  );
  const [availableDate, setAvailableDate] = useState<string>(
    propertyToEdit?.availableDate || '2026-10-01'
  );
  const [description, setDescription] = useState<string>(
    propertyToEdit?.description || ''
  );

  // Selected amenities
  const [amenities, setAmenities] = useState<string[]>(
    propertyToEdit?.amenities || []
  );
  const [customAmenityInput, setCustomAmenityInput] = useState('');

  // Photos (automatically ignore placeholder icons like /icon.svg or /universal-image-icon.svg so real uploads replace them)
  const [photos, setPhotos] = useState<string[]>(() =>
    stripPlaceholderPhotos(propertyToEdit?.photos)
  );
  const [compressing, setCompressing] = useState<boolean>(false);
  const [compressStats, setCompressStats] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const [publishSuccess, setPublishSuccess] = useState<boolean>(false);
  const [lastPublishedName, setLastPublishedName] = useState<string>('');
  const [customPropertyType, setCustomPropertyType] = useState<string>(
    propertyToEdit && !['House', 'Flat', 'Apartment', 'Cottage', 'Room', 'Shared Room', 'Student Accommodation', 'Boarding House', 'Commercial Property', 'Office', 'Warehouse', 'Land', 'Vehicle'].includes(propertyToEdit.propertyType)
      ? propertyToEdit.propertyType
      : ''
  );
  const [customRentBasis, setCustomRentBasis] = useState<string>(
    propertyToEdit && propertyToEdit.rentBasis && !['per month', 'per room', 'per house', 'per space', 'per bed', 'per semester / term', 'per week', 'per day'].includes(propertyToEdit.rentBasis)
      ? propertyToEdit.rentBasis
      : ''
  );
  const [customPaymentType, setCustomPaymentType] = useState<string>(
    propertyToEdit && propertyToEdit.paymentType && !['Once off payment', 'Installments', 'Negotiable', 'Payment terms accepted', 'Mortgage / Bank Finance'].includes(propertyToEdit.paymentType)
      ? propertyToEdit.paymentType
      : ''
  );
  const [showCustomAmenityInput, setShowCustomAmenityInput] = useState<boolean>(false);
  const [customAmenityText, setCustomAmenityText] = useState<string>('');

  const propertyTypes: PropertyType[] = [
    'House',
    'Flat',
    'Apartment',
    'Cottage',
    'Room',
    'Shared Room',
    'Student Accommodation',
    'Boarding House',
    'Commercial Property',
    'Office',
    'Warehouse',
    'Land',
    'Vehicle',
    'Other',
  ];

  const rentBasisOptions: RentBasis[] = [
    'per month',
    'per room',
    'per house',
    'per space',
    'per bed',
    'per semester / term',
    'per week',
    'per day',
    'Other',
  ];

  const salePaymentTypes: SalePaymentType[] = [
    'Once off payment',
    'Installments',
    'Negotiable',
    'Payment terms accepted',
    'Mortgage / Bank Finance',
    'Other',
  ];

  const resetForm = () => {
    setName('');
    setPropertyType('House');
    setCustomPropertyType('');
    setRoomsAvailable(1);
    setRentUsd(350);
    setRentBasis('per month');
    setCustomRentBasis('');
    setDepositUsd(350);
    setAskingPriceUsd(55000);
    setPaymentType('Once off payment');
    setCustomPaymentType('');
    setIsAgentListing(isUserAgent);
    setAgentFeeUsd(0);
    setSelectedProvince('Harare');
    setSelectedCity('Harare');
    setSelectedSuburb('Avondale');
    setCustomSuburb('');
    setAddress('');
    setBedrooms(3);
    setBathrooms(2);
    setLandSize('');
    setLandSizeUnit('m²');
    setVehicleType('Sedan');
    setCustomVehicleType('');
    setVehicleMakeModel('');
    setVehicleColour('');
    setVehicleCondition('Foreign Used (Ex-Japan)');
    setVehicleMileage('');
    setVehicleFuelGauge('');
    setAvailability('Immediate');
    setAvailableDate('2026-10-01');
    setDescription('');
    setAmenities([]);
    setCustomAmenityInput('');
    setCustomAmenityText('');
    setShowCustomAmenityInput(false);
    setPhotos([]);
    setCompressStats('');
    setFormError(null);
  };

  const handleAddCustomAmenity = () => {
    const trimmed = customAmenityText.trim();
    if (trimmed && !amenities.includes(trimmed)) {
      setAmenities(prev => [...prev, trimmed]);
      setCustomAmenityText('');
      setShowCustomAmenityInput(false);
    }
  };

  const standardAmenitiesList = [
    'Solar Power',
    'Borehole Water',
    'Prepaid ZESA',
    'WiFi',
    'Walled & Gated',
    'Water Tank',
    'Parking',
    '24/7 Security',
    'Furnished',
    'Pet Friendly',
    'Backup Generator',
    'Paved Driveway',
  ];

  const landAmenitiesList = [
    'Title Deeds Ready',
    'Cession Available',
    'ZESA Nearby',
    'Borehole / Water',
    'Fenced / Walled',
    'Tarred Road Access',
    'Flat Terrain',
    'Serviced Stand',
    'Corner Stand',
    'Subdivision Approved',
  ];

  const vehicleAmenitiesList = [
    'Air Conditioning',
    '4x4 / AWD',
    'Automatic Transmission',
    'Manual Transmission',
    'Diesel',
    'Petrol',
    'Hybrid / Electric',
    'Service History',
    'ZINARA Licensed',
    'Duty Paid / Registered',
    'Leather Interior',
    'Reverse Camera',
  ];

  const commonAmenitiesList =
    propertyType === 'Land'
      ? landAmenitiesList
      : propertyType === 'Vehicle'
      ? vehicleAmenitiesList
      : standardAmenitiesList;

  const cities = getCitiesByProvince(selectedProvince);
  const suburbs = getSuburbsByCity(selectedCity);

  const handleProvinceChange = (prov: string) => {
    setSelectedProvince(prov);
    const newCities = getCitiesByProvince(prov);
    const defaultCity = newCities[0] || '';
    setSelectedCity(defaultCity);
    const newSuburbs = getSuburbsByCity(defaultCity);
    setSelectedSuburb(newSuburbs[0] || '');
  };

  const handleCityChange = (city: string) => {
    setSelectedCity(city);
    const newSuburbs = getSuburbsByCity(city);
    setSelectedSuburb(newSuburbs[0] || '');
  };

  const toggleAmenity = (amenity: string) => {
    if (amenities.includes(amenity)) {
      setAmenities(amenities.filter(a => a !== amenity));
    } else {
      setAmenities([...amenities, amenity]);
    }
  };

  // Agent fee calculations (Requirement 3: max 10% on rental, max 2% on sale)
  const maxAgentFeeAllowed =
    listingCategory === 'rental'
      ? Math.round(Number(rentUsd || 0) * 0.1)
      : Math.round(Number(askingPriceUsd || 0) * 0.02);

  const currentAgentFeePercentage =
    listingCategory === 'rental'
      ? rentUsd > 0
        ? Number(((agentFeeUsd / rentUsd) * 100).toFixed(1))
        : 0
      : askingPriceUsd > 0
      ? Number(((agentFeeUsd / askingPriceUsd) * 100).toFixed(1))
      : 0;

  const isFeeExceeded = isAgentListing && agentFeeUsd > maxAgentFeeAllowed;

  const MAX_LISTING_PHOTOS = 3;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setFormError(null);
    const currentRealPhotos = stripPlaceholderPhotos(photos);
    const remainingSlots = MAX_LISTING_PHOTOS - currentRealPhotos.length;
    if (remainingSlots <= 0) {
      setFormError(`Maximum ${MAX_LISTING_PHOTOS} images allowed per property listing. Remove one photo to add another.`);
      e.target.value = '';
      return;
    }

    const filesToProcess = Array.from(files).slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setFormError(
        `Maximum ${MAX_LISTING_PHOTOS} images allowed per listing. Only the first ${remainingSlots} image(s) were added.`
      );
    }

    setCompressing(true);
    let originalTotal = 0;
    let compressedTotal = 0;

    try {
      const newPhotoUrls: string[] = [];
      for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        originalTotal += file.size;

        const compressed = await compressImage(file, 1000, 750, 0.75);
        compressedTotal += compressed.compressedSizeBytes;
        newPhotoUrls.push(compressed.dataUrl);
      }

      setPhotos(prev =>
        [...stripPlaceholderPhotos(prev), ...newPhotoUrls].slice(0, MAX_LISTING_PHOTOS)
      );
      const savedPercent = Math.round(
        ((originalTotal - compressedTotal) / (originalTotal || 1)) * 100
      );
      setCompressStats(
        `Compressed ${filesToProcess.length} photo(s) on-device (saved ${savedPercent}% storage for offline use)`
      );
    } catch (err) {
      console.error('Image compression failed', err);
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleStartReplacePhoto = (idx: number) => {
    replacePhotoIndexRef.current = idx;
    replaceFileInputRef.current?.click();
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetIdx = replacePhotoIndexRef.current;
    e.target.value = '';
    replacePhotoIndexRef.current = null;
    if (!file || targetIdx === null) return;

    setFormError(null);
    setCompressing(true);
    try {
      const compressed = await compressImage(file, 1000, 750, 0.75);
      setPhotos(prev => prev.map((img, i) => (i === targetIdx ? compressed.dataUrl : img)));
      const savedPercent = Math.round(
        ((file.size - compressed.compressedSizeBytes) / (file.size || 1)) * 100
      );
      setCompressStats(
        `Replaced photo #${targetIdx + 1} (compressed ${savedPercent}% on-device for fast sync)`
      );
    } catch (err) {
      console.error('Image replacement compression failed', err);
      setFormError('Could not process replacement image. Please choose another photo.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSwapPhotos = (idxA: number, idxB: number) => {
    if (idxA === idxB || idxA < 0 || idxB < 0 || idxA >= photos.length || idxB >= photos.length) return;
    setPhotos(prev => {
      const next = [...prev];
      const temp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = temp;
      return next;
    });
    if (idxA === 0 || idxB === 0) {
      setCompressStats('Updated Listing Preview cover photo. Save listing to sync changes.');
    } else {
      setCompressStats('Swapped photo order. Save listing to sync changes.');
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== idx));
    setCompressStats('Photo removed. Upload a replacement or save listing to update.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (isGuest || !currentUser || currentUser.id === 'guest_explorer' || !auth.currentUser) {
      setFormError('Please sign in with your account to publish or edit a property listing.');
      return;
    }

    // Validate agent fee limits
    if (isAgentListing && agentFeeUsd > maxAgentFeeAllowed) {
      const limitText =
        listingCategory === 'rental'
          ? `10% of monthly rent ($${maxAgentFeeAllowed})`
          : `2% of total sales price ($${maxAgentFeeAllowed.toLocaleString()})`;
      setFormError(`Agent fee cannot exceed ${limitText}. Please adjust the fee.`);
      return;
    }

    const suburbFinal = selectedSuburb === 'Other' ? customSuburb : selectedSuburb;

    const basePrice = listingCategory === 'sale' ? Number(askingPriceUsd) : Number(rentUsd);
    const rentZig = Math.round(basePrice * 27.5);

    const propertyId = propertyToEdit ? propertyToEdit.id : `prop_${Date.now()}`;

    const finalPropertyType =
      propertyType === 'Other'
        ? (customPropertyType.trim() || 'Other')
        : propertyType;

    const finalRentBasis =
      rentBasis === 'Other'
        ? (customRentBasis.trim() || 'Custom Terms')
        : rentBasis;

    const finalPaymentType =
      paymentType === 'Other'
        ? (customPaymentType.trim() || 'Custom Terms')
        : paymentType;

    const isLand = propertyType === 'Land';
    const isVehicle = propertyType === 'Vehicle';
    const parsedLandSize = Number(landSize);

    if (isLand && (!landSize.trim() || Number.isNaN(parsedLandSize) || parsedLandSize <= 0)) {
      setFormError('Please enter a valid Land Size greater than 0.');
      return;
    }

    const resolvedVehicleType =
      vehicleType === 'Other' ? customVehicleType.trim() : vehicleType;

    if (isVehicle) {
      if (!resolvedVehicleType) {
        setFormError('Please specify the Vehicle Type.');
        return;
      }
      if (
        !vehicleMakeModel.trim() ||
        !vehicleColour.trim() ||
        !vehicleCondition.trim() ||
        !vehicleMileage.trim()
      ) {
        setFormError(
          'Please enter Vehicle Make & Model, Colour, Condition, and Current Mileage.'
        );
        return;
      }
    }

    const realPhotos = stripPlaceholderPhotos(photos);
    if (realPhotos.length > MAX_LISTING_PHOTOS) {
      setFormError(`You can upload a maximum of ${MAX_LISTING_PHOTOS} images per listing.`);
      return;
    }

    const cappedPhotos = realPhotos.slice(0, MAX_LISTING_PHOTOS);

    const vehicleDetailsPayload: VehicleDetails | undefined = isVehicle
      ? {
          vehicleType: resolvedVehicleType.slice(0, 80),
          makeModel: vehicleMakeModel.trim().slice(0, 120),
          colour: vehicleColour.trim().slice(0, 50),
          condition: vehicleCondition.trim().slice(0, 60),
          mileage: vehicleMileage.trim().slice(0, 60),
          fuelGauge: vehicleFuelGauge.trim() ? vehicleFuelGauge.trim().slice(0, 60) : undefined,
        }
      : undefined;

    const propertyData: Property = {
      id: propertyId,
      landlordId: auth.currentUser.uid,
      landlordName: (currentUser.name || 'Property Owner').slice(0, 100),
      name: name.trim().slice(0, 150),
      propertyType: finalPropertyType.slice(0, 50) as PropertyType,
      listingCategory,
      askingPriceUsd: listingCategory === 'sale' ? Number(askingPriceUsd) : undefined,
      paymentType: listingCategory === 'sale' ? finalPaymentType.slice(0, 100) : undefined,
      roomsAvailable:
        propertyType === 'Room' || propertyType === 'Shared Room'
          ? Number(roomsAvailable)
          : undefined,
      rentUsd: basePrice,
      rentZig,
      rentBasis: listingCategory === 'rental' ? finalRentBasis.slice(0, 100) : undefined,
      depositUsd: listingCategory === 'rental' ? Number(depositUsd) : 0,
      isAgentListing,
      agentFeeUsd: isAgentListing && agentFeeUsd > 0 ? Number(agentFeeUsd) : undefined,
      agentFeePercentage:
        isAgentListing && agentFeeUsd > 0 ? currentAgentFeePercentage : undefined,
      agentName: isAgentListing ? currentUser.name || currentUser.companyName : undefined,
      province: selectedProvince,
      city: selectedCity.slice(0, 50),
      suburb: (suburbFinal || 'Central').slice(0, 100),
      address: address || `${suburbFinal}, ${selectedCity}`,
      bedrooms: isLand || isVehicle ? 0 : Number(bedrooms),
      bathrooms: isLand || isVehicle ? 0 : Number(bathrooms),
      landSize: isLand ? parsedLandSize : undefined,
      landSizeUnit: isLand ? landSizeUnit : undefined,
      vehicleDetails: vehicleDetailsPayload,
      photos:
        cappedPhotos.length > 0
          ? cappedPhotos
          : [getDefaultPlaceholderForPropertyType(propertyType)],
      amenities: amenities.slice(0, 30),
      description: description.slice(0, 5000),
      availability,
      availableDate: availability === 'From Date' ? availableDate : undefined,
      occupiedAt:
        availability === 'Occupied'
          ? propertyToEdit?.occupiedAt || Date.now()
          : undefined,
      views: propertyToEdit ? propertyToEdit.views : 0,
      rating: propertyToEdit?.rating !== undefined ? propertyToEdit.rating : undefined,
      ratingCount: propertyToEdit ? propertyToEdit.ratingCount : 0,
      moderationStatus: propertyToEdit?.moderationStatus || 'active',
      createdAt: propertyToEdit?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    const cleanPropertyData = sanitizeForFirestore(propertyData);
    const contactPayload = sanitizeForFirestore({
      id: propertyId,
      ownerId: currentUser.id,
      phone: currentUser.phone || '',
      whatsappNumber: currentUser.whatsappNumber || currentUser.phone || '',
      email: currentUser.email || '',
      updatedAt: Date.now(),
    });

    if (propertyToEdit) {
      await db.properties.put(cleanPropertyData);
      if (navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await Promise.all([
              setDoc(doc(firestoreDb, 'properties', propertyId), cleanPropertyData),
              setDoc(doc(firestoreDb, 'propertyContacts', propertyId), contactPayload),
            ]);
          });
        } catch (err) {
          console.warn('Could not update Firestore listing online, queued:', err);
          await offlineSyncService.enqueueAction('update_listing', cleanPropertyData);
        }
      } else {
        await offlineSyncService.enqueueAction('update_listing', cleanPropertyData);
      }
    } else {
      await db.properties.put(cleanPropertyData);
      if (navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await Promise.all([
              setDoc(doc(firestoreDb, 'properties', propertyId), cleanPropertyData),
              setDoc(doc(firestoreDb, 'propertyContacts', propertyId), contactPayload),
            ]);
          });
        } catch (err) {
          console.warn('Could not post Firestore listing online, queued:', err);
          await offlineSyncService.enqueueAction('create_listing', cleanPropertyData);
        }
      } else {
        await offlineSyncService.enqueueAction('create_listing', cleanPropertyData);
      }
    }

    // Add local notification
    await db.notifications.add({
      id: `notif_${Date.now()}`,
      userId: currentUser.id,
      title: isEdit ? 'Listing Updated' : 'Listing Published',
      message: `"${name}" (${listingCategory === 'sale' ? 'For Sale' : 'For Rent'}) was ${
        isEdit ? 'updated' : 'published'
      } successfully.`,
      type: 'property_match',
      read: false,
      timestamp: Date.now(),
    });

    onCreated(propertyData);
    setLastPublishedName(name);
    resetForm();
    setPublishSuccess(true);
  };

  // Visual Confirmation Screen (Requirement 1: green check mark with message and resolve to blank form)
  if (publishSuccess) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden p-6 sm:p-8 space-y-6 animate-in zoom-in-95 duration-200 my-auto border border-emerald-200 text-center">
          {/* Green Checkmark */}
          <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto ring-8 ring-emerald-50 shadow-sm animate-in zoom-in-75 duration-300">
            <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
          </div>

          <div className="space-y-2">
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-tight">
              Success! Your Property is successfully saved to the Listings
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              {lastPublishedName ? `"${lastPublishedName}"` : 'Your property listing'} is now live, stored in local offline memory, and synced live across Zimbabwe.
            </p>
          </div>

          {/* Quick Confirmation Banner */}
          <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-center gap-2 text-xs text-emerald-900 font-semibold">
            <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Form resolved to blank — ready for another new listing!</span>
          </div>

          {/* Actions */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setPublishSuccess(false);
                setCategoryChosen(false);
              }}
              className="w-full sm:w-auto px-5 py-3 bg-emerald-700 hover:bg-emerald-800 active:scale-98 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Add Another New Listing</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-5 py-3 bg-slate-100 hover:bg-slate-200 active:scale-98 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              Done & View Listings
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Step 0: User chooses whether they are creating a listing for sale or a rental property (Requirement 2)
  if (!categoryChosen) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden p-6 sm:p-8 space-y-6 animate-in zoom-in-95 duration-150 my-auto border border-slate-200">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                New Property Listing
              </span>
              <h2 className="text-lg font-black text-slate-900 mt-1">
                Choose Listing Type to Advertise
              </h2>
              <p className="text-xs text-slate-500">
                Select whether you are listing a rental property or selling a property
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Card 1: Rental Property */}
            <button
              type="button"
              onClick={() => {
                setListingCategory('rental');
                setCategoryChosen(true);
              }}
              className="p-5 rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/40 hover:bg-emerald-50 hover:border-emerald-600 transition flex flex-col items-center text-center space-y-3 cursor-pointer group shadow-2xs text-left"
            >
              <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center group-hover:scale-105 transition shadow-sm">
                <Home className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="font-extrabold text-sm text-slate-900 group-hover:text-emerald-800">
                  Rental Property
                </h3>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  List houses, flats, cottages, rooms, land, or vehicles with flexible rent & deposit
                </p>
              </div>
              <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-3 py-1 rounded-xl">
                Create Rental Listing →
              </span>
            </button>

            {/* Card 2: Property for Sale */}
            <button
              type="button"
              onClick={() => {
                setListingCategory('sale');
                setCategoryChosen(true);
              }}
              className="p-5 rounded-2xl border-2 border-amber-500/30 bg-amber-50/40 hover:bg-amber-50 hover:border-amber-600 transition flex flex-col items-center text-center space-y-3 cursor-pointer group shadow-2xs text-left"
            >
              <div className="w-14 h-14 rounded-2xl bg-amber-600 text-white flex items-center justify-center group-hover:scale-105 transition shadow-sm">
                <Tag className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="font-extrabold text-sm text-slate-900 group-hover:text-amber-800">
                  Property for Sale
                </h3>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  List houses, stands, plots, land, vehicles, or commercial properties with asking price & terms
                </p>
              </div>
              <span className="text-xs font-bold text-amber-800 bg-amber-100 px-3 py-1 rounded-xl">
                Create Sale Listing →
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <span>{isEdit ? 'Edit Property Listing' : 'Advertise New Property Listing'}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 uppercase">
                {listingCategory === 'sale' ? 'For Sale' : 'For Rent'}
              </span>
            </h2>
            <p className="text-xs text-slate-300">
              Instant offline-first persistence • Synced to Zimbabwe cloud database
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-5 space-y-4 text-xs">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* 1. Choose Listing Purpose: For Rent vs For Sale (Requirement 2) */}
          <div>
            <label className="block font-bold text-slate-800 mb-1.5">
              1. What type of listing are you creating? *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setListingCategory('rental')}
                className={`p-3 rounded-xl border text-left flex items-center gap-3 transition cursor-pointer ${
                  listingCategory === 'rental'
                    ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/20 text-emerald-950 font-bold'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div
                  className={`p-2 rounded-lg ${
                    listingCategory === 'rental'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Home className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold">Rental Property</h4>
                  <p className="text-[10px] text-slate-500">Monthly lease or tenant sublet</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setListingCategory('sale')}
                className={`p-3 rounded-xl border text-left flex items-center gap-3 transition cursor-pointer ${
                  listingCategory === 'sale'
                    ? 'border-amber-600 bg-amber-50/80 ring-2 ring-amber-500/20 text-amber-950 font-bold'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div
                  className={`p-2 rounded-lg ${
                    listingCategory === 'sale'
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Tag className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold">Property for Sale</h4>
                  <p className="text-[10px] text-slate-500">Selling house, land, or building</p>
                </div>
              </button>
            </div>
          </div>

          {/* Property Headline */}
          <div>
            <label className="block font-bold text-slate-800 mb-1">
              Property Headline / Title *
            </label>
            <input
              type="text"
              required
              placeholder={
                propertyType === 'Vehicle'
                  ? listingCategory === 'sale'
                    ? 'e.g. 2019 Toyota Hilux GD-6 Double Cab for Sale'
                    : 'e.g. Toyota Hilux Double Cab Available for Hire / Lease'
                  : propertyType === 'Land'
                  ? listingCategory === 'sale'
                    ? 'e.g. 2,000 m² Residential Stand with Title Deeds'
                    : 'e.g. Commercial Open Yard / Agricultural Plot for Lease'
                  : listingCategory === 'sale'
                  ? 'e.g. Modern 4-Bed House for Sale with Title Deeds & Borehole'
                  : 'e.g. Spacious 2-Bed Cottage with 5kVA Solar & Prolific Borehole'
              }
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-xs font-medium"
            />
          </div>

          {/* Type & Availability */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-800 mb-1">Property Type *</label>
              <select
                value={propertyType}
                onChange={e => {
                  const val = e.target.value as PropertyType;
                  setPropertyType(val);
                  if (val === 'Room' || val === 'Shared Room') {
                    setRentBasis('per room');
                  } else if (val === 'House') {
                    setRentBasis('per house');
                  } else if (val === 'Commercial Property' || val === 'Warehouse') {
                    setRentBasis('per space');
                  }
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden bg-white text-xs font-semibold"
              >
                {propertyTypes.map(t => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              {propertyType === 'Other' && (
                <div className="mt-2 space-y-1 animate-in fade-in duration-150">
                  <label className="block text-[11px] font-bold text-emerald-800">
                    Specify Custom Property Type *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={
                      listingCategory === 'sale'
                        ? 'e.g. Commercial Plot, Agricultural Holding, Industrial Yard'
                        : 'e.g. Workshop with Cottage, Student Cluster, Bedsitter, Single Room'
                    }
                    value={customPropertyType}
                    onChange={e => setCustomPropertyType(e.target.value)}
                    className="w-full px-3 py-1.5 bg-emerald-50/60 border border-emerald-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-800 mb-1">Status / Availability</label>
              <select
                value={availability}
                onChange={e => setAvailability(e.target.value as AvailabilityStatus)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden bg-white text-xs"
              >
                <option value="Immediate">
                  {listingCategory === 'sale' ? 'Available Immediately' : 'Immediate'}
                </option>
                <option value="Next Month">Next Month</option>
                <option value="From Date">Specific Date (Choose Calendar)</option>
                <option value="Occupied">
                  {listingCategory === 'sale' ? 'Mark Sold / Taken (Active 24h)' : 'Occupied / Taken (Active 24h)'}
                </option>
              </select>
            </div>
          </div>

          {/* Pricing Section (Requirement 2) */}
          {listingCategory === 'rental' ? (
            /* Rental Pricing */
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200">
              <div>
                <label className="block font-bold text-emerald-950 mb-1">
                  Monthly Rent (USD $) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 font-bold text-slate-500">$</span>
                  <input
                    type="number"
                    required
                    min={10}
                    value={rentUsd}
                    onChange={e => setRentUsd(Number(e.target.value))}
                    className="w-full pl-7 pr-3 py-1.5 bg-white border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-emerald-950 mb-1">
                  Rent Pricing Basis *
                </label>
                <select
                  value={rentBasis}
                  onChange={e => setRentBasis(e.target.value as RentBasis)}
                  className="w-full px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs font-semibold text-slate-800"
                >
                  {rentBasisOptions.map(rb => (
                    <option key={rb} value={rb}>
                      {rb}
                    </option>
                  ))}
                </select>

                {rentBasis === 'Other' && (
                  <div className="mt-2 space-y-1 animate-in fade-in duration-150">
                    <label className="block text-[10px] font-bold text-emerald-900">
                      Specify Custom Rent Pricing Basis *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Per Semester, Bi-monthly, Per Quarter, Per Night"
                      value={customRentBasis}
                      onChange={e => setCustomRentBasis(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-emerald-400 rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-hidden"
                    />
                  </div>
                )}

                <p className="text-[10px] text-emerald-700 mt-1 font-medium">
                  Billed {rentBasis === 'Other' && customRentBasis.trim() ? customRentBasis : rentBasis}
                </p>
              </div>

              <div>
                <label className="block font-bold text-emerald-950 mb-1">
                  Security Deposit (USD $) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 font-bold text-slate-500">$</span>
                  <input
                    type="number"
                    required
                    min={0}
                    value={depositUsd}
                    onChange={e => setDepositUsd(Number(e.target.value))}
                    className="w-full pl-7 pr-3 py-1.5 bg-white border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold text-slate-900"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">Refundable deposit</p>
              </div>
            </div>
          ) : (
            /* Properties for Sale: Replaced Monthly Rent & Rent Basis with Asking Price & Payment Type */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-amber-50/70 p-3.5 rounded-xl border border-amber-200">
              <div>
                <label className="block font-bold text-amber-950 mb-1">
                  Asking Price (USD $) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 font-bold text-slate-500">$</span>
                  <input
                    type="number"
                    required
                    min={100}
                    value={askingPriceUsd}
                    onChange={e => setAskingPriceUsd(Number(e.target.value))}
                    className="w-full pl-7 pr-3 py-2 bg-white border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 font-bold text-slate-900 text-xs"
                    placeholder="e.g. 55000"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-amber-950 mb-1">
                  Payment Type *
                </label>
                <select
                  value={paymentType}
                  onChange={e => setPaymentType(e.target.value as SalePaymentType)}
                  className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-slate-800"
                >
                  {salePaymentTypes.map(pt => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>

                {paymentType === 'Other' && (
                  <div className="mt-2 space-y-1 animate-in fade-in duration-150">
                    <label className="block text-[10px] font-bold text-amber-950">
                      Specify Custom Payment Type / Terms *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 50% Down + 12 Month Terms, Asset Swap / Barter, Escrow"
                      value={customPaymentType}
                      onChange={e => setCustomPaymentType(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white border border-amber-400 rounded-lg text-xs font-medium focus:ring-2 focus:ring-amber-500 outline-hidden"
                    />
                  </div>
                )}

                <p className="text-[10px] text-amber-800 mt-1 font-medium">
                  Terms accepted by seller:{' '}
                  {paymentType === 'Other' && customPaymentType.trim() ? customPaymentType : paymentType}
                </p>
              </div>
            </div>
          )}

          {/* Agent Fee Section (Requirement 3) */}
          <div className="bg-indigo-50/70 p-3.5 rounded-xl border border-indigo-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAgentListing}
                  onChange={e => setIsAgentListing(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-bold text-xs text-indigo-950 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-indigo-700" />
                  <span>Enlist as Real Estate Agent / Include Agent Fee</span>
                </span>
              </label>
              {isUserAgent && (
                <span className="text-[10px] font-bold bg-indigo-200 text-indigo-900 px-2 py-0.5 rounded-full">
                  Agent Account
                </span>
              )}
            </div>

            {isAgentListing && (
              <div className="pt-1 space-y-1.5">
                <label className="block font-bold text-indigo-950 text-xs">
                  Agent Fee (USD $)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 font-bold text-slate-500">$</span>
                  <input
                    type="number"
                    min={0}
                    max={maxAgentFeeAllowed}
                    value={agentFeeUsd}
                    onChange={e => setAgentFeeUsd(Number(e.target.value))}
                    className={`w-full pl-7 pr-3 py-1.5 bg-white border rounded-lg focus:ring-2 font-bold text-xs text-slate-900 ${
                      isFeeExceeded
                        ? 'border-rose-500 focus:ring-rose-500 text-rose-900'
                        : 'border-indigo-300 focus:ring-indigo-500'
                    }`}
                    placeholder={`e.g. ${maxAgentFeeAllowed}`}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={`font-semibold ${
                      isFeeExceeded ? 'text-rose-600 font-bold' : 'text-indigo-800'
                    }`}
                  >
                    {listingCategory === 'rental'
                      ? `Max allowed fee is 10% of monthly rent ($${maxAgentFeeAllowed})`
                      : `Max allowed fee is 2% of total sales price ($${maxAgentFeeAllowed.toLocaleString()})`}
                  </span>
                  <span className="text-slate-500">
                    Fee: {currentAgentFeePercentage}%
                  </span>
                </div>
                {isFeeExceeded && (
                  <p className="text-[11px] text-rose-600 font-bold">
                    ⚠️ Fee of ${agentFeeUsd} exceeds maximum permissible rate of $
                    {maxAgentFeeAllowed}.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Zimbabwe Location Database Pickers */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
            <h4 className="font-bold text-slate-900 text-xs">
              Zimbabwe Location (Preloaded Offline)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Province
                </label>
                <select
                  value={selectedProvince}
                  onChange={e => handleProvinceChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                >
                  {ZIMBABWE_PROVINCES.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  City / Town
                </label>
                <select
                  value={selectedCity}
                  onChange={e => handleCityChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                >
                  {cities.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Suburb / Area
                </label>
                <select
                  value={selectedSuburb}
                  onChange={e => setSelectedSuburb(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                >
                  {suburbs.map(s => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value="Other">Other / Not Listed</option>
                </select>
              </div>
            </div>

            {selectedSuburb === 'Other' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Specify Suburb Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Madokero, Helensvale"
                  value={customSuburb}
                  onChange={e => setCustomSuburb(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Street / Physical Address
              </label>
              <input
                type="text"
                placeholder="e.g. 14 Bath Road, Avondale"
                value={address}
                onChange={e => setAddress(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>

          {/* Conditional Specs: Land Size (m² / ha), Vehicle Details, or Bedrooms & Bathrooms */}
          {propertyType === 'Land' ? (
            <div className="bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200 space-y-2.5 animate-in fade-in duration-150">
              <h4 className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                <Maximize2 className="w-4 h-4 text-emerald-700" />
                <span>Land Size & Measurement Unit</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Land Size *
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min={0.01}
                    placeholder={landSizeUnit === 'ha' ? 'e.g. 2.5' : 'e.g. 2000'}
                    value={landSize}
                    onChange={e => setLandSize(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs font-bold focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Unit (m² or Hectares) *
                  </label>
                  <select
                    value={landSizeUnit}
                    onChange={e => setLandSizeUnit(e.target.value as LandSizeUnit)}
                    className="w-full px-3 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  >
                    <option value="m²">m² (Square Meters)</option>
                    <option value="ha">ha (Hectares)</option>
                  </select>
                </div>
              </div>
              {landSize && Number(landSize) > 0 && (
                <p className="text-[11px] text-emerald-800 font-semibold">
                  Listed land area: {Number(landSize).toLocaleString()} {landSizeUnit}
                </p>
              )}
            </div>
          ) : propertyType === 'Vehicle' ? (
            <div className="bg-sky-50/70 p-3.5 rounded-xl border border-sky-200 space-y-3 animate-in fade-in duration-150">
              <h4 className="font-bold text-sky-950 text-xs flex items-center gap-1.5">
                <Car className="w-4 h-4 text-sky-700" />
                <span>Vehicle Details</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Vehicle Type *
                  </label>
                  <select
                    value={vehicleType}
                    onChange={e => setVehicleType(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-sky-500 outline-hidden"
                  >
                    {presetVehicleTypes.map(vt => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                    <option value="Other">Other (Specify)</option>
                  </select>
                  {vehicleType === 'Other' && (
                    <input
                      type="text"
                      required
                      placeholder="Specify vehicle type (e.g. Tipper Truck, Boat)"
                      value={customVehicleType}
                      onChange={e => setCustomVehicleType(e.target.value)}
                      className="mt-2 w-full px-3 py-1.5 bg-white border border-sky-400 rounded-lg text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Vehicle Make & Model *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Toyota Hilux 2.8 GD-6, Honda Fit"
                    value={vehicleMakeModel}
                    onChange={e => setVehicleMakeModel(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Colour *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Silver Metallic, Pearl White"
                    value={vehicleColour}
                    onChange={e => setVehicleColour(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Condition *
                  </label>
                  <select
                    value={vehicleCondition}
                    onChange={e => setVehicleCondition(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-sky-500 outline-hidden"
                  >
                    {vehicleConditionOptions.map(cond => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1 flex items-center gap-1">
                    <Gauge className="w-3.5 h-3.5 text-sky-700" />
                    <span>Current Mileage (Dashboard Odometer Reading) *</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 84,500 km"
                    value={vehicleMileage}
                    onChange={e => setVehicleMileage(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Fuel Gauge <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Full Tank, 3/4, Half, 1/4"
                    value={vehicleFuelGauge}
                    onChange={e => setVehicleFuelGauge(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                  />
                </div>
              </div>
            </div>
          ) : (
            /* Rooms and Bathrooms */
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Bedrooms</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={bedrooms}
                  onChange={e => setBedrooms(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Bathrooms</label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={bathrooms}
                  onChange={e => setBathrooms(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
          )}

          {/* Amenities Multi-Select with Other + Specify Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block font-bold text-slate-800">
                Verified Amenities & Features ({amenities.length} selected)
              </label>
              <button
                type="button"
                onClick={() => setShowCustomAmenityInput(!showCustomAmenityInput)}
                className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Specify Other Feature</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {commonAmenitiesList.map(a => {
                const isSelected = amenities.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAmenity(a)}
                    className={`py-1.5 px-2.5 rounded-lg border text-left transition flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-bold'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <span className="truncate">{a}</span>
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  </button>
                );
              })}

              {/* Other button triggering custom amenity text entry */}
              <button
                type="button"
                onClick={() => setShowCustomAmenityInput(true)}
                className={`py-1.5 px-2.5 rounded-lg border text-left transition flex items-center justify-between cursor-pointer ${
                  showCustomAmenityInput
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-bold ring-1 ring-emerald-500'
                    : 'border-dashed border-emerald-300 text-emerald-800 hover:bg-emerald-50/50 bg-white'
                }`}
              >
                <span>Other (Specify)</span>
                <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              </button>
            </div>

            {/* Custom Amenity Specify Input Area */}
            {showCustomAmenityInput && (
              <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 space-y-2 animate-in fade-in duration-150">
                <label className="block text-[11px] font-bold text-emerald-900">
                  Specify Custom Feature or Amenity *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="e.g. Swimming Pool, Solar Geyser, Walk-in Closet, CCTV, Electric Fence"
                    value={customAmenityText}
                    onChange={e => setCustomAmenityText(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomAmenity();
                      }
                    }}
                    className="flex-1 px-3 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs outline-hidden focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomAmenity}
                    className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition cursor-pointer shrink-0"
                  >
                    Add Feature
                  </button>
                </div>
              </div>
            )}

            {/* Selected Custom Amenities chips that can be removed */}
            {amenities.filter(a => !commonAmenitiesList.includes(a)).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-slate-400 font-semibold">Custom Added:</span>
                {amenities
                  .filter(a => !commonAmenitiesList.includes(a))
                  .map(ca => (
                    <span
                      key={ca}
                      className="inline-flex items-center gap-1 text-[11px] bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded-md font-semibold"
                    >
                      <span>{ca}</span>
                      <button
                        type="button"
                        onClick={() => setAmenities(amenities.filter(a => a !== ca))}
                        className="hover:text-rose-600 transition cursor-pointer"
                        title="Remove custom amenity"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* Photos Upload, Replace, Remove & Preview Swap (Maximum 3 images per listing) */}
          <div ref={photosSectionRef} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block font-bold text-slate-800">
                Property Photos ({photos.length} / {MAX_LISTING_PHOTOS} max)
              </label>
              {photos.length > 1 && (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Swap photos or click &ldquo;Preview&rdquo; to set cover image
                </span>
              )}
            </div>

            <input
              ref={replaceFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleReplaceFileChange}
              className="hidden"
            />

            <div className="flex items-center gap-3">
              <label
                className={`px-4 py-2 rounded-xl border font-bold transition flex items-center gap-2 ${
                  photos.length >= MAX_LISTING_PHOTOS
                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>
                  {photos.length >= MAX_LISTING_PHOTOS ? 'Max 3 Photos Reached' : 'Upload Photos (Max 3)'}
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  disabled={photos.length >= MAX_LISTING_PHOTOS}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {compressing && (
                <span className="text-xs text-emerald-700 animate-pulse font-semibold">
                  Compressing for fast offline load...
                </span>
              )}
            </div>

            {compressStats && (
              <p className="text-[10px] text-emerald-700 font-medium">{compressStats}</p>
            )}

            {photos.length === 0 ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-slate-200/60 border border-slate-300/60 p-1 shrink-0 overflow-hidden">
                  <img
                    src={getDefaultPlaceholderForPropertyType(propertyType)}
                    alt={propertyType === 'Vehicle' ? 'Universal Image Placeholder' : 'Comfort Property Listings Default'}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-[11px] text-slate-500 leading-tight">
                  <span className="font-bold text-slate-800 block">
                    {propertyType === 'Vehicle' ? 'No vehicle photos uploaded' : 'No property photos uploaded'}
                  </span>
                  <span>
                    {propertyType === 'Vehicle'
                      ? 'A universal image placeholder icon will automatically be used until you attach vehicle photos.'
                      : (
                        <>
                          The official 3D <strong>icon.svg</strong> of this app will automatically be used as your default listing image placeholder.
                        </>
                      )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                {photos.map((p, idx) => {
                  const isPreviewCover = idx === 0;
                  return (
                    <div
                      key={`${idx}_${p.slice(0, 24)}`}
                      className={`rounded-xl overflow-hidden border bg-white shadow-2xs flex flex-col ${
                        isPreviewCover ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200'
                      }`}
                    >
                      <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                        <img src={p} alt={`Listing photo ${idx + 1}`} className="w-full h-full object-cover" />
                        <span
                          className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold shadow-xs flex items-center gap-1 ${
                            isPreviewCover
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900/75 text-white'
                          }`}
                        >
                          {isPreviewCover && <Star className="w-2.5 h-2.5 fill-white" />}
                          <span>{isPreviewCover ? 'Listing Preview' : `Photo #${idx + 1}`}</span>
                        </span>
                      </div>

                      {/* Visible Photo Controls: Swap / Set Preview / Replace / Remove */}
                      <div className="p-2 bg-slate-50 border-t border-slate-100 space-y-1.5">
                        {photos.length > 1 && (
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleSwapPhotos(idx, idx - 1)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              title="Swap with previous photo"
                            >
                              <ArrowLeft className="w-3 h-3" />
                            </button>

                            {!isPreviewCover ? (
                              <button
                                type="button"
                                onClick={() => handleSwapPhotos(idx, 0)}
                                className="flex-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                title="Swap with photo #1 to show in listings preview"
                              >
                                <Star className="w-3 h-3 text-emerald-600" />
                                <span>Set Preview</span>
                              </button>
                            ) : (
                              <span className="flex-1 text-center text-[10px] font-bold text-emerald-700">
                                Cover Photo
                              </span>
                            )}

                            <button
                              type="button"
                              disabled={idx === photos.length - 1}
                              onClick={() => handleSwapPhotos(idx, idx + 1)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              title="Swap with next photo"
                            >
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={compressing}
                            onClick={() => handleStartReplacePhoto(idx)}
                            className="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Replace this photo with a different image"
                          >
                            <RefreshCw className="w-3 h-3 text-emerald-700" />
                            <span>Replace</span>
                          </button>

                          <button
                            type="button"
                            disabled={compressing}
                            onClick={() => handleRemovePhoto(idx)}
                            className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Remove this photo from listing"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="block font-bold text-slate-800 mb-1">
              Detailed Description
            </label>
            <textarea
              rows={3}
              placeholder={
                propertyType === 'Vehicle'
                  ? 'Describe engine performance, service history, registration/logbook paperwork, tyres, interior, and terms...'
                  : propertyType === 'Land'
                  ? 'Describe zoning (residential/commercial/agricultural), paperwork (title deeds/cession), terrain, road access, and nearby utilities...'
                  : 'Describe solar system capacity (e.g. 5kVA), water backup, proximity to shopping centres/schools, security, and quietness...'
              }
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-xs"
            />
          </div>

          {/* Sales Transaction Disclaimer Note (Requirement 2 Mandatory Disclaimer) */}
          {listingCategory === 'sale' && (
            <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl text-amber-950 space-y-1.5 shadow-2xs">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="font-extrabold text-xs">
                  Important Sales & Legal Paperwork Disclaimer:
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-900 font-medium">
                On selling properties, verify all paperwork and proof of payments and make sure you make Agreements of Sale documents before any transactions is finalised. This application does not guarantee any Agreement of Sale or Proof of Payment whatsoever.
              </p>
            </div>
          )}

          {/* Submit Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={compressing || !name || isFeeExceeded}
              className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold transition disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {listingCategory === 'sale' ? 'Publish Sale Listing' : 'Publish Rental Listing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
