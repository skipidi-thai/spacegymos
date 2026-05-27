
export type LeadStatus = 'New' | 'Contacted' | 'Booked' | 'No-Show' | 'Callback';

export type Lead = {
  id: string;
  name: string;
  contact: string;
  branch: string;
  status: LeadStatus;
  lastContact: string;
  campaignId: string;
  notes?: string;
  avatar: string;
};

export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  roleId: string;
  branchId: string;
  photoURL?: string;
  ghlUserId?: string;
}

export interface Role {
  id: string;
  name: string;
  permissions: string;
}

export interface GHLCalendar {
  id: string;
  name: string;
  description?: string;
  locationId?: string;
  teamMembers?: any[];
  eventType?: string;
  isDefault?: boolean;
  isActive?: boolean;
}

export interface Branch {
  id: string;
  name: string;
  address: string;
  phone?: string;
  order?: number;
  contactsApiKey?: string; // v1
  contactsV2ApiKey?: string; // v2
  contactsLocationId?: string; // v2
  opportunitiesApiKey?: string; // v1
  opportunitiesV2ApiKey?: string; // v2
  opportunitiesLocationId?: string; // v2
  tasksApiKey?: string;
  tasksV2ApiKey?: string;
  notesApiKey?: string;
  notesV2ApiKey?: string;
  invoicesApiKey?: string;
  invoicesLocationId?: string;
  calendarsApiKey?: string;
  calendarsLocationId?: string;
  usersV2ApiKey?: string;
  usersLocationId?: string;
  memberProgressPurchasedFieldId?: string;
  memberProgressAttendedFieldId?: string;
  memberProgressRemainingFieldId?: string;
  memberProgressCourseFieldId?: string;
  memberProgressStartFieldId?: string;
  memberProgressEndFieldId?: string;
  inbody?: {
    apiKey?: string;
    account?: string;
    webhookSecret?: string;
    updatedAt?: string;
  };
  socialChatbot?: {
    fbPageId?: string;
    fbToken?: string;
    platform?: string;
    lineToken?: string;
  };
}

export interface GHLInvoice {
    id: string;
    invoiceNumber: string;
    contactDetails?: {
        id: string;
        name: string;
        email: string;
    };
    status: 'paid' | 'sent' | 'draft' | 'overdue' | 'void' | 'partially_paid';
    total: number;
    currency: string;
    createdAt: string;
    dueDate: string;
    name?: string;
    termsNotes?: string;
    assignedTo?: string;
}

export interface GHLContact {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  tags?: string[];
  dateAdded: string;
  dateUpdated?: string;
  customFields?: {id: string, value: any}[];
}

export interface OpportunityAttachment {
  name: string;
  url: string;
  storagePath: string;
  size: number;
  type: string;
  createdAt: any; // Firestore Timestamp
}

export interface GhlOpportunity {
  id: string;
  name: string;
  monetaryValue: number;
  pipelineId: string;
  pipelineStageId: string;
  status: 'open' | 'won' | 'lost' | 'abandoned';
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
  lastStatusChangeAt?: string;
  photoURL?: string;
  inputAttachments?: OpportunityAttachment[];
  outputAttachments?: OpportunityAttachment[];
  contact?: {
    id?: string;
    name?: string;
    email?: string;
    phone?: string;
  }
}

export interface GHLAppointment {
    id: string;
    calendarId: string;
    contactId?: string;
    assignedUserId?: string;
    title: string;
    startTime: string;
    endTime: string;
    appointmentStatus?: 'confirmed' | 'cancelled' | 'new' | 'invalid' | 'showed' | 'noshow' | 'scheduled';
    status?: 'confirmed' | 'cancelled' | 'new' | 'invalid' | 'showed' | 'noshow' | 'scheduled';
    createdAt?: string;
    updatedAt?: string;
    contact?: {
      id: string;
      name?: string;
      firstName?: string;
      lastName?: string;
    };
    user?: {
      id: string;
      name: string;
    };
    calendar?: { // I will add this field when aggregating results
      id: string;
      name: string;
    },
    createdBy?: {
      userId: string;
      source: string;
    },
}

export interface GHLUser {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  role: 'agency' | 'account' | 'admin' | 'user';
  locationIds?: string[];
  permissions?: {
    [key: string]: any;
  };
  jobPosition?: 'Employee' | 'Trainer' | 'Marketing' | 'Telesales' | 'manager' | 'Unassigned';
}

export interface CompanySummaryStats {
  totalRevenue: number;
  totalPaidInvoices: number;
  totalLeads: number;
  totalAppointments: number;
  totalShow: number;
  totalNoShow: number;
  totalCancelled: number;
  totalWon: number;
  totalTraining: number;
  totalTrainingAppointments: number;
}

export interface BranchDailyStat {
    id: string;
    name: string;
    rank: number;
    totalRevenue: number;
    paidInvoicesCount: number;
    leads: number;
    appointments: number;
    show: number;
    noShow: number;
    cancelled: number;
    won: number;
    conversionRate: number;
    training: number;
    totalTrainingAppointments: number;
}

export interface DailySummary {
  id: string; // YYYY-MM-DD
  date: string; // YYYY-MM-DD
  summary: CompanySummaryStats;
  branchStats: Omit<BranchDailyStat, 'rank' | 'conversionRate'>[];
}

export interface CustomerProgress {
  id: string; // Corresponds to contactId
  purchased?: number;
  attended?: number;
  remaining?: number;
  progress?: 'good' | 'unchanged' | 'bad' | null;
  course?: string;
  membershipStartDate?: string;
  membershipEndDate?: string;
  wonBy?: string;
  wonByDate?: string;
  wonBy2?: string;
  wonBy2Date?: string;
  socialUserId?: string; // ID of the linked social chat
  linkedAgreementId?: string; // ID of the linked MembershipAgreement
  linkedHealthInfoId?: string; // ID of the linked MemberHealthInfo
}

export interface HealthLog {
  id: string;
  type: 'food' | 'inbody' | 'smartwatch' | 'other';
  data: any;
  analysis: string;
  source: string;
  platform: string;
  timestamp: string; // ISO String in client
  imageUrl?: string | null;
}

export interface ContentItem {
  id: string;
  name: string;
  type: string; // 'folder' or a MIME type
  ownerId: string;
  parentId: string | null;
  storagePath?: string;
  downloadUrl?: string;
  size?: number;
  createdAt: any; // Firestore Timestamp
  updatedAt: any; // Firestore Timestamp
  sharedWith?: string[];
}

export interface SocialChatSummary {
  id: string;
  adminId: string;
  platform: 'line' | 'facebook';
  socialUserId: string;
  userName: string;
  avatarUrl: string;
  lastMessage: string;
  updatedAt: any;
  linkedContactId?: string; // ID of the linked member/contact
  linkedRelationId?: string; // ID of the Opportunity (Relation)
  linkedBranchId?: string; // ID of the branch the contact belongs to
}
