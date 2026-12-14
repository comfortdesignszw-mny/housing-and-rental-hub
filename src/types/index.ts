export type UserRole = 'tenant' | 'landlord' | 'property_manager' | 'agent' | 'admin' | 'guest';

export type SubscriptionTier = 'free' | 'pro' | 'agent_pro' | 'featured';
export type SubscriptionStatus = 'none' | 'active' | 'cancelled' | 'expired';

export type NotificationSoundChoice = 'chime' | 'marimba' | 'bell' | 'echo' | 'none';

export interface NotificationSettings {
  pushEnabled: boolean;
  soundEnabled: boolean;
  soundChoice: NotificationSoundChoice;
  wakeDeviceEnabled: boolean;
  topBarTileEnabled: boolean;
  vibrateEnabled: boolean;
  silentMode: boolean;
}

export interface User {
  id: string;
  name: string;
  companyName?: string;
  email: string;
  phone: string;
  whatsappNumber?: string;
  role: UserRole;
  avatar?: string;
  verified: boolean;
  createdAt: number;
  bio?: string;
  city?: string;
  birthDate?: string; // ISO YYYY-MM-DD
  age?: number;
  ageConfirmed?: boolean;
  whatsappNotificationsEnabled?: boolean;
  emailNotificationsEnabled?: boolean;
  subscriptionTier?: SubscriptionTier;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionRenewsAt?: number;
  subscriptionAutoRenew?: boolean;
  notificationSettings?: NotificationSettings;
  accountStatus?: 'active' | 'suspended' | 'banned';
  suspendedReason?: string;
  verifiedByAdminAt?: number;
}

export interface ContactRecord {
  id: string;
  ownerId: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  updatedAt: number;
}

export type ListingReportReason =
  | 'fake'
  | 'copyright'
  | 'nudity'
  | 'sexual_harassment'
  | 'public_unrest'
  | 'other';

export interface ListingReport {
  id: string;
  propertyId: string;
  propertyTitle: string;
  landlordId: string;
  landlordName: string;
  reporterId: string;
  reporterName: string;
  reporterEmail?: string;
  reason: ListingReportReason;
  details: string;
  status: 'pending' | 'approved_suspended' | 'approved_banned' | 'dismissed';
  reviewedByAdminId?: string;
  reviewedAt?: number;
  adminNotes?: string;
  createdAt: number;
}

export type PropertyType =
  | 'House'
  | 'Flat'
  | 'Apartment'
  | 'Cottage'
  | 'Room'
  | 'Shared Room'
  | 'Student Accommodation'
  | 'Boarding House'
  | 'Commercial Property'
  | 'Office'
  | 'Warehouse'
  | 'Land'
  | 'Vehicle'
  | 'Other'
  | (string & {});

export type LandSizeUnit = 'm²' | 'ha';

export interface VehicleDetails {
  vehicleType: string;
  makeModel: string;
  colour: string;
  condition: string;
  mileage: string;
  fuelGauge?: string;
}

export type AvailabilityStatus = 'Immediate' | 'Next Month' | 'From Date' | 'Occupied';

export type RentBasis =
  | 'per month'
  | 'per room'
  | 'per house'
  | 'per space'
  | 'per bed'
  | 'per semester / term'
  | 'per week'
  | 'per day'
  | 'Other'
  | (string & {});

export type ListingCategory = 'rental' | 'sale';

export type SalePaymentType =
  | 'Once off payment'
  | 'Installments'
  | 'Negotiable'
  | 'Payment terms accepted'
  | 'Mortgage / Bank Finance'
  | 'Other'
  | (string & {});

export interface Property {
  id: string;
  landlordId: string;
  landlordName: string;
  landlordPhone?: string;
  landlordEmail?: string;
  name: string;
  propertyType: PropertyType;
  listingCategory?: ListingCategory; // 'rental' (default) or 'sale'
  askingPriceUsd?: number; // For sale properties
  paymentType?: SalePaymentType; // 'Once off payment', 'Installments', 'Negotiable'
  rentUsd: number; // Monthly rent for rentals, or base/asking value
  rentZig?: number;
  rentBasis?: RentBasis;
  depositUsd: number;
  isAgentListing?: boolean;
  agentFeeUsd?: number; // Up to 10% of rent for rental, up to 2% of price for sale
  agentFeePercentage?: number;
  agentName?: string;
  province: string;
  city: string;
  town?: string;
  suburb: string;
  address: string;
  bedrooms: number;
  bathrooms: number;
  roomsAvailable?: number;
  landSize?: number;
  landSizeUnit?: LandSizeUnit;
  vehicleDetails?: VehicleDetails;
  photos: string[];
  amenities: string[]; // e.g. 'Solar Power', 'Borehole Water', 'WiFi', 'Parking', '24/7 Security', 'Furnished', 'Pet Friendly', 'Prepaid ZESA', 'Water Tank', 'Backup Generator', 'Walled & Gated'
  description: string;
  availability: AvailabilityStatus;
  availableDate?: string;
  occupiedAt?: number;
  moderationStatus?: 'active' | 'hidden_by_admin' | 'removed';
  gpsLat?: number;
  gpsLng?: number;
  featured?: boolean;
  views: number;
  rating?: number;
  ratingCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Tenant {
  id: string;
  landlordId: string;
  propertyId: string;
  propertyName: string;
  unitNumber?: string;
  name: string;
  phone: string;
  email: string;
  moveInDate: string;
  depositPaid: number;
  rentAmount: number;
  currency: 'USD' | 'ZiG';
  leaseEnd: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  status: 'active' | 'notice_given' | 'overdue' | 'past';
  notes?: string;
  createdAt: number;
}

export type PaymentMethod =
  | 'Cash (USD)'
  | 'EcoCash'
  | 'InnBucks'
  | 'Mukuru'
  | 'Bank Transfer (ZIPIT)'
  | 'Card Payment';

export interface RentPayment {
  id: string;
  propertyId: string;
  propertyName: string;
  tenantId: string;
  tenantName: string;
  landlordId: string;
  amount: number;
  currency: 'USD' | 'ZiG';
  dueDate: string;
  paymentDate?: string;
  status: 'paid' | 'partial' | 'pending' | 'overdue';
  paymentMethod?: PaymentMethod;
  reference?: string;
  receiptNumber?: string;
  notes?: string;
  createdAt: number;
}

export interface Lease {
  id: string;
  propertyId: string;
  propertyName: string;
  tenantId: string;
  tenantName: string;
  landlordId: string;
  unitNumber?: string;
  startDate: string;
  endDate: string;
  monthlyRent: number;
  deposit: number;
  terms: string;
  renewalDate?: string;
  status: 'active' | 'expiring_soon' | 'expired' | 'terminated';
  documentNotes?: string;
  createdAt: number;
}

export type MaintenanceCategory =
  | 'Plumbing'
  | 'Electrical'
  | 'Damage Report'
  | 'Security / Locks'
  | 'Borehole / Water'
  | 'Solar / Power'
  | 'Roof / Ceiling'
  | 'General Request';

export type MaintenanceUrgency = 'low' | 'medium' | 'high' | 'emergency';
export type MaintenanceStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface MaintenanceRequest {
  id: string;
  propertyId: string;
  propertyName: string;
  tenantId: string;
  tenantName: string;
  landlordId: string;
  category: MaintenanceCategory;
  title: string;
  description: string;
  urgency: MaintenanceUrgency;
  status: MaintenanceStatus;
  photos: string[];
  reportedAt: number;
  resolvedAt?: number;
  updatedAt?: number;
  estimatedCost?: number;
  assignedTo?: string;
}

export interface RoommateProfile {
  id: string;
  userId: string;
  name: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other';
  occupation: string;
  budgetUsd: number;
  studentStatus: 'Student' | 'Working Professional' | 'Both';
  universityOrWorkplace: string;
  preferredProvinces: string[];
  preferredCities: string[];
  preferredSuburbs: string[];
  accommodationTypeWanted: PropertyType[];
  moveInDate: string;
  cleanliness: 'Very Clean' | 'Moderate' | 'Relaxed';
  sleepSchedule: 'Early Bird' | 'Night Owl' | 'Flexible';
  smokingPreference: 'Non-Smoker' | 'Smoker' | 'Outside Only' | 'Doesn\'t Matter';
  drinkingPreference: 'Non-Drinker' | 'Social Drinker' | 'Doesn\'t Matter';
  guestPolicy: 'No Overnight Guests' | 'Weekends Only' | 'Occasional' | 'Flexible';
  petTolerance: 'Loves Pets' | 'No Pets' | 'Neutral';
  bio: string;
  avatar: string;
  phone?: string;
  email?: string;
  verified: boolean;
  createdAt: number;
}

export interface RentalApplication {
  id: string;
  propertyId: string;
  propertyName: string;
  landlordId: string;
  applicantId: string;
  applicantName: string;
  applicantPhone: string;
  applicantEmail?: string;
  proposedMoveInDate: string;
  occupantsCount: number;
  employmentStatus: string;
  monthlyIncomeUsd?: number;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  appliedAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  recipientId: string;
  recipientName: string;
  content: string;
  photoUrl?: string;
  status: 'sent' | 'delivered' | 'read' | 'queued';
  timestamp: number;
  offlineId?: string;
}

export interface Conversation {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  participantRoles: Record<string, UserRole>;
  lastMessage: string;
  lastMessageTime: number;
  unreadCount: number;
  propertyId?: string;
  propertyName?: string;
}

export interface SavedListing {
  id: string;
  userId: string;
  propertyId: string;
  savedAt: number;
}

export interface LikedRoommate {
  id: string;
  userId: string;
  roommateProfileId: string;
  likedAt: number;
}

export interface SavedPropertyNeeded {
  id: string;
  userId: string;
  propertyNeededId: string;
  savedAt: number;
}

export interface PropertyNeeded {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantPhone?: string;
  tenantWhatsApp?: string;
  tenantEmail?: string;
  propertyTypeNeeded: string; // e.g., '1 Room', '2 Rooms', 'Full House', 'Shared Room', '2 Bedroom Flat', 'Cottage', etc.
  locationPreferred: string; // e.g. 'Avondale, Harare'
  city: string;
  suburb: string;
  province?: string;
  availabilityDate: string; // e.g. 'Immediate' or date
  amenitiesPreferred: string[]; // e.g. ['Borehole Water', 'Prepaid ZESA', 'Solar System', 'Walled & Gated', 'Parking Space', 'Pet Friendly']
  budgetUsd: number;
  description: string;
  contactPreference?: 'WhatsApp' | 'Phone Call' | 'Both';
  status: 'active' | 'fulfilled' | 'cancelled' | 'found';
  offersCount?: number;
  views?: number;
  foundAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PropertyOffer {
  id: string;
  propertyNeededId: string;
  tenantId: string;
  tenantName: string;
  landlordId: string;
  landlordName: string;
  landlordRole?: 'landlord' | 'property_manager' | 'agent' | string;
  landlordPhone?: string;
  landlordWhatsApp?: string;
  propertyId?: string;
  propertyName: string;
  propertyType: string;
  location: string;
  rentUsd: number;
  depositUsd: number;
  availableFrom: string;
  amenities: string[];
  photoUrl?: string;
  notes: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type:
    | 'rent_due'
    | 'property_match'
    | 'roommate_match'
    | 'lease_expiry'
    | 'application_update'
    | 'maintenance_update'
    | 'property_offer'
    | 'property_rating'
    | 'property_favorite'
    | 'message'
    | 'report_submitted'
    | 'account_status';
  read: boolean;
  timestamp: number;
  actionUrl?: string;
}

export interface ClassifiedAd {
  id: string;
  adminId: string;
  title: string;
  description: string;
  imageUrl: string;
  imageSourceType?: 'upload' | 'url' | 'default';
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  whatsappNumber?: string;
  category: 'promotional' | 'classified';
  active: boolean;
  createdAt: number;
  updatedAt?: number;
}

export interface OfflineQueueItem {
  id: string;
  actionType:
    | 'create_listing'
    | 'update_listing'
    | 'create_property_needed'
    | 'update_property_needed'
    | 'delete_property_needed'
    | 'make_property_offer'
    | 'send_message'
    | 'submit_application'
    | 'submit_maintenance'
    | 'record_payment'
    | 'update_maintenance_status'
    | 'send_notification'
    | 'save_classified_ad'
    | 'delete_classified_ad'
    | 'submit_report';
  payload: any;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  createdAt: number;
  retryCount: number;
  errorMessage?: string;
}

