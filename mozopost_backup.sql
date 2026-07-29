--
-- PostgreSQL database dump
--

\restrict 5olzP3Tkj9klUXCpiBSOQDCIMIr9fWqNMsCQU4KuRkEcnSw7AxmcUw7eOcOgiAF

-- Dumped from database version 18.4 (Homebrew)
-- Dumped by pg_dump version 18.4 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: blacklist_type; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.blacklist_type AS ENUM (
    'mobile',
    'email',
    'gst',
    'ip',
    'pan',
    'device'
);


ALTER TYPE public.blacklist_type OWNER TO mozo_admin;

--
-- Name: cod_settlement_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.cod_settlement_status AS ENUM (
    'pending',
    'processing',
    'settled',
    'on_hold',
    'disputed'
);


ALTER TYPE public.cod_settlement_status OWNER TO abhiradadiya;

--
-- Name: courier_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.courier_status AS ENUM (
    'active',
    'inactive',
    'testing',
    'error'
);


ALTER TYPE public.courier_status OWNER TO abhiradadiya;

--
-- Name: credit_billing_cycle; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.credit_billing_cycle AS ENUM (
    'daily',
    'D1',
    'D2',
    'weekly',
    'fortnightly',
    'monthly'
);


ALTER TYPE public.credit_billing_cycle OWNER TO abhiradadiya;

--
-- Name: credit_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.credit_status AS ENUM (
    'active',
    'frozen',
    'suspended',
    'removed'
);


ALTER TYPE public.credit_status OWNER TO abhiradadiya;

--
-- Name: detected_language; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.detected_language AS ENUM (
    'hindi',
    'tamil',
    'telugu',
    'gujarati',
    'marathi',
    'bengali',
    'kannada',
    'malayalam',
    'punjabi',
    'odia',
    'english',
    'unknown'
);


ALTER TYPE public.detected_language OWNER TO mozo_admin;

--
-- Name: email_event; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.email_event AS ENUM (
    'order_booked',
    'order_picked',
    'order_in_transit',
    'order_out_for_delivery',
    'order_delivered',
    'order_rto',
    'order_cancelled',
    'order_ndr',
    'wallet_recharge',
    'wallet_low_balance',
    'wallet_debit',
    'cod_remittance',
    'kyc_approved',
    'kyc_rejected',
    'welcome',
    'password_reset',
    'weight_dispute_raised',
    'weight_dispute_resolved',
    'credit_limit_assigned',
    'credit_near_limit',
    'credit_exhausted',
    'bulk_upload_complete',
    'pickup_confirmed',
    'pickup_failed'
);


ALTER TYPE public.email_event OWNER TO mozo_admin;

--
-- Name: email_status; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.email_status AS ENUM (
    'queued',
    'sent',
    'failed',
    'bounced',
    'opened'
);


ALTER TYPE public.email_status OWNER TO mozo_admin;

--
-- Name: kyc_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.kyc_status AS ENUM (
    'pending',
    'submitted',
    'verified',
    'rejected'
);


ALTER TYPE public.kyc_status OWNER TO abhiradadiya;

--
-- Name: margin_type; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.margin_type AS ENUM (
    'fixed',
    'percentage'
);


ALTER TYPE public.margin_type OWNER TO abhiradadiya;

--
-- Name: ndr_action; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.ndr_action AS ENUM (
    'reattempt',
    'update_address',
    'hold',
    'rto',
    'customer_confirm'
);


ALTER TYPE public.ndr_action OWNER TO abhiradadiya;

--
-- Name: ndr_reason; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.ndr_reason AS ENUM (
    'customer_not_available',
    'wrong_address',
    'refused_delivery',
    'premises_closed',
    'out_of_delivery_area',
    'fake_attempt',
    'other'
);


ALTER TYPE public.ndr_reason OWNER TO abhiradadiya;

--
-- Name: order_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.order_status AS ENUM (
    'unprocessed',
    'booked',
    'picked',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'rto_initiated',
    'rto_in_transit',
    'rto_delivered',
    'cancelled',
    'failed',
    'lost'
);


ALTER TYPE public.order_status OWNER TO abhiradadiya;

--
-- Name: payment_cycle; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.payment_cycle AS ENUM (
    'D1',
    'D2',
    'D3',
    'weekly',
    'custom'
);


ALTER TYPE public.payment_cycle OWNER TO abhiradadiya;

--
-- Name: payment_mode; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.payment_mode AS ENUM (
    'prepaid',
    'cod'
);


ALTER TYPE public.payment_mode OWNER TO abhiradadiya;

--
-- Name: pickup_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.pickup_status AS ENUM (
    'scheduled',
    'picked_up',
    'failed',
    'cancelled'
);


ALTER TYPE public.pickup_status OWNER TO abhiradadiya;

--
-- Name: risk_level; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.risk_level AS ENUM (
    'safe',
    'medium',
    'high',
    'critical'
);


ALTER TYPE public.risk_level OWNER TO mozo_admin;

--
-- Name: security_event; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.security_event AS ENUM (
    'login_attempt',
    'failed_otp',
    'multiple_devices',
    'duplicate_order',
    'fake_mobile',
    'high_rto',
    'ip_flagged',
    'account_blocked',
    'cod_held',
    'wallet_frozen',
    'kyc_rejected',
    'suspicious_upload'
);


ALTER TYPE public.security_event OWNER TO mozo_admin;

--
-- Name: store_platform; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.store_platform AS ENUM (
    'shopify',
    'woocommerce',
    'opencart',
    'magento',
    'shopline',
    'dukaan',
    'custom_api'
);


ALTER TYPE public.store_platform OWNER TO mozo_admin;

--
-- Name: sync_status; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.sync_status AS ENUM (
    'idle',
    'syncing',
    'error',
    'paused'
);


ALTER TYPE public.sync_status OWNER TO mozo_admin;

--
-- Name: ticket_priority; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.ticket_priority AS ENUM (
    'low',
    'medium',
    'high',
    'critical'
);


ALTER TYPE public.ticket_priority OWNER TO abhiradadiya;

--
-- Name: ticket_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.ticket_status AS ENUM (
    'open',
    'in_progress',
    'escalated',
    'closed'
);


ALTER TYPE public.ticket_status OWNER TO abhiradadiya;

--
-- Name: translation_status; Type: TYPE; Schema: public; Owner: mozo_admin
--

CREATE TYPE public.translation_status AS ENUM (
    'pending',
    'translated',
    'approved',
    'rejected',
    'manual_review'
);


ALTER TYPE public.translation_status OWNER TO mozo_admin;

--
-- Name: user_role; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.user_role AS ENUM (
    'seller',
    'master_admin',
    'super_admin',
    'staff'
);


ALTER TYPE public.user_role OWNER TO abhiradadiya;

--
-- Name: user_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.user_status AS ENUM (
    'active',
    'suspended',
    'pending_kyc',
    'inactive'
);


ALTER TYPE public.user_status OWNER TO abhiradadiya;

--
-- Name: wallet_txn_type; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.wallet_txn_type AS ENUM (
    'credit',
    'debit',
    'adjustment',
    'refund',
    'cod_settlement',
    'credit_utilized',
    'credit_repaid',
    'credit_cod_recovered'
);


ALTER TYPE public.wallet_txn_type OWNER TO abhiradadiya;

--
-- Name: weight_dispute_reason; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.weight_dispute_reason AS ENUM (
    'wrong_weight',
    'volumetric_mismatch',
    'dimensional_error',
    'courier_error',
    'other'
);


ALTER TYPE public.weight_dispute_reason OWNER TO abhiradadiya;

--
-- Name: weight_dispute_status; Type: TYPE; Schema: public; Owner: abhiradadiya
--

CREATE TYPE public.weight_dispute_status AS ENUM (
    'open',
    'under_review',
    'approved',
    'rejected',
    'refund_pending',
    'refund_processed'
);


ALTER TYPE public.weight_dispute_status OWNER TO abhiradadiya;

--
-- Name: generate_mozopost_order_id(); Type: FUNCTION; Schema: public; Owner: abhiradadiya
--

CREATE FUNCTION public.generate_mozopost_order_id() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.mozopost_order_id IS NULL THEN
    NEW.mozopost_order_id :=
      'MP' || TO_CHAR(NOW(),'YYMM') || LPAD(nextval('mozopost_order_seq')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END; $$;


ALTER FUNCTION public.generate_mozopost_order_id() OWNER TO abhiradadiya;

--
-- Name: generate_ticket_number(); Type: FUNCTION; Schema: public; Owner: abhiradadiya
--

CREATE FUNCTION public.generate_ticket_number() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.ticket_number :=
    'TKT-' || TO_CHAR(NOW(),'YYYY') || '-' ||
    LPAD(nextval('ticket_seq')::TEXT, 5, '0');
  RETURN NEW;
END; $$;


ALTER FUNCTION public.generate_ticket_number() OWNER TO abhiradadiya;

--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: abhiradadiya
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;


ALTER FUNCTION public.touch_updated_at() OWNER TO abhiradadiya;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: address_translations; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.address_translations (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    order_id uuid,
    seller_id uuid NOT NULL,
    original_address text NOT NULL,
    original_city text,
    original_state text,
    original_pincode character varying(10),
    detected_language public.detected_language DEFAULT 'unknown'::public.detected_language,
    detection_confidence numeric(5,2) DEFAULT 0,
    translated_address text,
    translated_city text,
    translated_state text,
    translated_pincode character varying(10),
    translation_confidence numeric(5,2) DEFAULT 0,
    translation_provider character varying(50) DEFAULT 'google'::character varying,
    status public.translation_status DEFAULT 'pending'::public.translation_status,
    seller_edited boolean DEFAULT false,
    final_address text,
    final_city text,
    final_state text,
    approved_by uuid,
    approved_at timestamp with time zone,
    rejection_reason text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.address_translations OWNER TO mozo_admin;

--
-- Name: admin_impersonation_logs; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.admin_impersonation_logs (
    id integer NOT NULL,
    admin_email character varying(255) NOT NULL,
    admin_user_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    created_at timestamp without time zone DEFAULT now()
);


ALTER TABLE public.admin_impersonation_logs OWNER TO mozo_admin;

--
-- Name: admin_impersonation_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: mozo_admin
--

CREATE SEQUENCE public.admin_impersonation_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.admin_impersonation_logs_id_seq OWNER TO mozo_admin;

--
-- Name: admin_impersonation_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: mozo_admin
--

ALTER SEQUENCE public.admin_impersonation_logs_id_seq OWNED BY public.admin_impersonation_logs.id;


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid,
    action character varying(100) NOT NULL,
    entity_type character varying(50),
    entity_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.audit_logs OWNER TO mozo_admin;

--
-- Name: blacklist; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.blacklist (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    type public.blacklist_type NOT NULL,
    value character varying(255) NOT NULL,
    reason text,
    added_by uuid,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.blacklist OWNER TO mozo_admin;

--
-- Name: cod_remittances; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.cod_remittances (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    total_orders integer DEFAULT 0,
    total_cod_amount numeric(15,2) DEFAULT 0,
    net_amount numeric(15,2) DEFAULT 0,
    payment_cycle public.payment_cycle DEFAULT 'D2'::public.payment_cycle,
    due_date date,
    status public.cod_settlement_status DEFAULT 'pending'::public.cod_settlement_status,
    settled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    utr_number character varying(50),
    payment_mode character varying(20) DEFAULT 'neft'::character varying,
    bank_reference text,
    settled_by uuid,
    gross_amount numeric(10,2) DEFAULT 0,
    wallet_due numeric(10,2) DEFAULT 0,
    credit_used numeric(10,2) DEFAULT 0,
    adjustments numeric(10,2) DEFAULT 0
);


ALTER TABLE public.cod_remittances OWNER TO mozo_admin;

--
-- Name: courier_credentials; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.courier_credentials (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    courier_id uuid,
    environment character varying(20) DEFAULT 'production'::character varying,
    api_key_encrypted text,
    api_secret_encrypted text,
    extra_encrypted text,
    is_active boolean DEFAULT true,
    last_tested_at timestamp with time zone,
    test_status character varying(50),
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.courier_credentials OWNER TO mozo_admin;

--
-- Name: courier_serviceability; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.courier_serviceability (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    courier_id uuid,
    pincode character varying(10) NOT NULL,
    supports_delivery boolean DEFAULT true,
    supports_cod boolean DEFAULT true
);


ALTER TABLE public.courier_serviceability OWNER TO mozo_admin;

--
-- Name: couriers; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.couriers (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(100) NOT NULL,
    code character varying(50) NOT NULL,
    status public.courier_status DEFAULT 'active'::public.courier_status,
    supports_cod boolean DEFAULT true,
    supports_prepaid boolean DEFAULT true,
    priority integer DEFAULT 50,
    is_mock boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.couriers OWNER TO mozo_admin;

--
-- Name: credit_facilities; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.credit_facilities (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    credit_limit numeric(12,2) DEFAULT 0 NOT NULL,
    status public.credit_status DEFAULT 'active'::public.credit_status NOT NULL,
    billing_cycle public.credit_billing_cycle DEFAULT 'D2'::public.credit_billing_cycle NOT NULL,
    auto_block_at_limit boolean DEFAULT true,
    alert_threshold_pct integer DEFAULT 80,
    assigned_by uuid,
    assigned_at timestamp with time zone DEFAULT now(),
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.credit_facilities OWNER TO mozo_admin;

--
-- Name: credit_transactions; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.credit_transactions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    credit_facility_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    order_id uuid,
    type character varying(30) NOT NULL,
    amount numeric(12,2) NOT NULL,
    outstanding_before numeric(12,2) NOT NULL,
    outstanding_after numeric(12,2) NOT NULL,
    description text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.credit_transactions OWNER TO mozo_admin;

--
-- Name: sellers; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.sellers (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid,
    business_name character varying(255) NOT NULL,
    business_type character varying(100),
    gstin character varying(20),
    pan character varying(20),
    bank_account_name character varying(255),
    bank_account_number character varying(50),
    bank_ifsc character varying(20),
    auto_allocate_courier boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    account_manager_id uuid,
    referral_code character varying(20),
    referred_by uuid,
    phone character varying(20),
    website character varying(255),
    notes text,
    daily_order_limit integer DEFAULT 0,
    weekly_order_limit integer DEFAULT 0,
    monthly_order_limit integer DEFAULT 0,
    cod_amount_limit numeric(10,2) DEFAULT 0,
    security_deposit numeric(10,2) DEFAULT 0,
    merchant_level integer DEFAULT 1,
    risk_score integer DEFAULT 0,
    company_address text,
    return_address text,
    same_address boolean DEFAULT false,
    payment_cycle character varying(50) DEFAULT 'Weekly'::character varying,
    credit_limit numeric(10,2) DEFAULT 0,
    auto_recover_cod boolean DEFAULT true,
    sales_manager_id uuid,
    gst_verified boolean DEFAULT false,
    gst_trade_name character varying(255),
    gst_constitution character varying(100),
    gst_status character varying(50),
    gst_address text
);


ALTER TABLE public.sellers OWNER TO mozo_admin;

--
-- Name: users; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.users (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    tenant_id uuid,
    email character varying(255) NOT NULL,
    phone character varying(20),
    password_hash text NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100),
    role public.user_role DEFAULT 'seller'::public.user_role NOT NULL,
    status public.user_status DEFAULT 'pending_kyc'::public.user_status,
    kyc_status public.kyc_status DEFAULT 'pending'::public.kyc_status,
    email_verified boolean DEFAULT false,
    last_login_at timestamp with time zone,
    login_attempts integer DEFAULT 0,
    locked_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    department character varying(100),
    designation character varying(100),
    kyc_rejection_reason text
);


ALTER TABLE public.users OWNER TO mozo_admin;

--
-- Name: wallets; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.wallets (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    balance numeric(15,2) DEFAULT 0,
    credit_outstanding numeric(12,2) DEFAULT 0,
    low_balance_alert_threshold numeric(10,2) DEFAULT 500,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.wallets OWNER TO mozo_admin;

--
-- Name: credit_utilization_summary; Type: VIEW; Schema: public; Owner: mozo_admin
--

CREATE VIEW public.credit_utilization_summary AS
 SELECT cf.id,
    s.business_name,
    u.email,
    cf.credit_limit,
    cf.status,
    cf.billing_cycle,
    w.balance AS wallet_balance,
    w.credit_outstanding,
    (cf.credit_limit - w.credit_outstanding) AS available_credit,
        CASE
            WHEN (cf.credit_limit > (0)::numeric) THEN round(((w.credit_outstanding / cf.credit_limit) * (100)::numeric), 2)
            ELSE (0)::numeric
        END AS utilization_pct,
        CASE
            WHEN (w.credit_outstanding >= cf.credit_limit) THEN 'exhausted'::text
            WHEN ((cf.credit_limit > (0)::numeric) AND ((w.credit_outstanding / cf.credit_limit) >= 0.8)) THEN 'near_limit'::text
            ELSE 'ok'::text
        END AS risk_band,
    cf.auto_block_at_limit,
    cf.alert_threshold_pct
   FROM (((public.credit_facilities cf
     JOIN public.sellers s ON ((s.id = cf.seller_id)))
     JOIN public.users u ON ((u.id = s.user_id)))
     JOIN public.wallets w ON ((w.seller_id = cf.seller_id)));


ALTER VIEW public.credit_utilization_summary OWNER TO mozo_admin;

--
-- Name: email_logs; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.email_logs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    smtp_config_id uuid,
    template_id uuid,
    to_email character varying(255) NOT NULL,
    to_name character varying(255),
    subject character varying(500) NOT NULL,
    status public.email_status DEFAULT 'queued'::public.email_status,
    error_message text,
    seller_id uuid,
    order_id uuid,
    sent_at timestamp with time zone,
    opened_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.email_logs OWNER TO mozo_admin;

--
-- Name: email_templates; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.email_templates (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    event public.email_event NOT NULL,
    subject character varying(500) NOT NULL,
    body_html text NOT NULL,
    body_text text,
    is_active boolean DEFAULT true,
    variables jsonb DEFAULT '[]'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.email_templates OWNER TO mozo_admin;

--
-- Name: future_cod_requests; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.future_cod_requests (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    requested_amt numeric(12,2) NOT NULL,
    approved_amt numeric(12,2),
    status character varying(20) DEFAULT 'pending'::character varying,
    fee_pct numeric(5,2) DEFAULT 1.50,
    fee_amount numeric(10,2),
    net_amount numeric(12,2),
    admin_notes text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    disbursed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.future_cod_requests OWNER TO mozo_admin;

--
-- Name: global_settings; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.global_settings (
    key character varying(100) NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.global_settings OWNER TO mozo_admin;

--
-- Name: label_courier_templates; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.label_courier_templates (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    courier_code character varying(50) NOT NULL,
    template_id integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.label_courier_templates OWNER TO mozo_admin;

--
-- Name: label_settings; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.label_settings (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    show_logo boolean DEFAULT true,
    show_brand_name boolean DEFAULT true,
    show_gst boolean DEFAULT false,
    show_return_addr boolean DEFAULT true,
    label_size character varying(20) DEFAULT '4x6'::character varying,
    template_id integer DEFAULT 1,
    logo_url text,
    brand_name character varying(255),
    return_address text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    show_mobile boolean DEFAULT false,
    label_image_url text
);


ALTER TABLE public.label_settings OWNER TO mozo_admin;

--
-- Name: margin_settings; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.margin_settings (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    courier_id uuid,
    margin_type public.margin_type DEFAULT 'fixed'::public.margin_type NOT NULL,
    margin_value numeric(10,2) DEFAULT 5 NOT NULL,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.margin_settings OWNER TO mozo_admin;

--
-- Name: merchant_courier_access; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.merchant_courier_access (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    courier_id uuid,
    is_enabled boolean DEFAULT true,
    priority integer DEFAULT 50
);


ALTER TABLE public.merchant_courier_access OWNER TO mozo_admin;

--
-- Name: merchant_risk_scores; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.merchant_risk_scores (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    risk_score integer DEFAULT 0,
    risk_level public.risk_level DEFAULT 'safe'::public.risk_level,
    merchant_level integer DEFAULT 1,
    flags jsonb DEFAULT '[]'::jsonb,
    last_evaluated_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.merchant_risk_scores OWNER TO mozo_admin;

--
-- Name: mozopost_order_seq; Type: SEQUENCE; Schema: public; Owner: mozo_admin
--

CREATE SEQUENCE public.mozopost_order_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.mozopost_order_seq OWNER TO mozo_admin;

--
-- Name: ndr_records; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.ndr_records (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    order_id uuid,
    attempt_number integer DEFAULT 1,
    ndr_reason public.ndr_reason NOT NULL,
    ndr_at timestamp with time zone DEFAULT now(),
    action_taken public.ndr_action,
    action_at timestamp with time zone,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.ndr_records OWNER TO mozo_admin;

--
-- Name: notification_rules; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.notification_rules (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    event public.email_event NOT NULL,
    send_to character varying(20) DEFAULT 'seller'::character varying NOT NULL,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.notification_rules OWNER TO mozo_admin;

--
-- Name: notifications; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.notifications (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid,
    title character varying(255) NOT NULL,
    body text NOT NULL,
    type character varying(50),
    is_read boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.notifications OWNER TO mozo_admin;

--
-- Name: order_items; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.order_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    order_id uuid NOT NULL,
    sku character varying(255) DEFAULT 'UNKNOWN'::character varying,
    name character varying(500) NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    unit_price numeric(12,2) DEFAULT 0,
    weight_kg numeric(8,3) DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    tax_rate numeric(5,2) DEFAULT 0,
    hsn_code character varying(255)
);


ALTER TABLE public.order_items OWNER TO mozo_admin;

--
-- Name: orders; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.orders (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    mozopost_order_id character varying(30),
    seller_order_id character varying(255),
    status public.order_status DEFAULT 'unprocessed'::public.order_status,
    payment_mode public.payment_mode DEFAULT 'prepaid'::public.payment_mode NOT NULL,
    consignee_name character varying(255) NOT NULL,
    consignee_phone character varying(20) NOT NULL,
    consignee_email character varying(255),
    consignee_address1 text NOT NULL,
    consignee_address2 text,
    consignee_city character varying(100) NOT NULL,
    consignee_state character varying(100) NOT NULL,
    consignee_pincode character varying(10) NOT NULL,
    warehouse_id uuid,
    dead_weight_kg numeric(8,3) NOT NULL,
    length_cm numeric(8,2),
    width_cm numeric(8,2),
    height_cm numeric(8,2),
    volumetric_weight_kg numeric(8,3),
    billed_weight_kg numeric(8,3),
    declared_value numeric(12,2) DEFAULT 0,
    num_pieces integer DEFAULT 1,
    item_description text,
    courier_id uuid,
    awb_number character varying(100),
    auto_allocated boolean DEFAULT true,
    base_freight numeric(10,2) DEFAULT 0,
    cod_charge numeric(10,2) DEFAULT 0,
    margin_applied numeric(10,2) DEFAULT 0,
    total_freight numeric(10,2) DEFAULT 0,
    cod_amount numeric(12,2) DEFAULT 0,
    label_url text,
    fraud_score integer,
    fraud_flags jsonb DEFAULT '[]'::jsonb,
    courier_charged_weight_kg numeric(8,3),
    weight_discrepancy_gm integer DEFAULT 0,
    weight_discrepancy_auto_flagged boolean DEFAULT false,
    courier_extra_charge numeric(10,2) DEFAULT 0,
    last_tracking_status character varying(100),
    last_tracking_at timestamp with time zone,
    rto_initiated_at timestamp with time zone,
    channel character varying(50) DEFAULT 'dashboard'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    shopify_order_id character varying(100),
    total_discount numeric(12,2) DEFAULT 0,
    total_tax numeric(12,2) DEFAULT 0
);


ALTER TABLE public.orders OWNER TO mozo_admin;

--
-- Name: pickup_requests; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.pickup_requests (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    warehouse_id uuid,
    courier_id uuid,
    pickup_date date NOT NULL,
    expected_package_count integer DEFAULT 1,
    status public.pickup_status DEFAULT 'scheduled'::public.pickup_status,
    created_at timestamp with time zone DEFAULT now(),
    time_slot character varying(50),
    notes text
);


ALTER TABLE public.pickup_requests OWNER TO mozo_admin;

--
-- Name: pincode_master; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.pincode_master (
    pincode character varying(10) NOT NULL,
    city character varying(100),
    state character varying(100),
    zone character varying(5) DEFAULT 'C'::character varying,
    is_active boolean DEFAULT true
);


ALTER TABLE public.pincode_master OWNER TO mozo_admin;

--
-- Name: rate_cards; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.rate_cards (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    courier_id uuid,
    zone_from character varying(10) DEFAULT 'ALL'::character varying NOT NULL,
    zone_to character varying(10) DEFAULT 'ALL'::character varying NOT NULL,
    min_weight_kg numeric(8,3) DEFAULT 0 NOT NULL,
    max_weight_kg numeric(8,3) DEFAULT 50 NOT NULL,
    base_rate numeric(10,2) NOT NULL,
    additional_rate_per_kg numeric(10,2) DEFAULT 0,
    cod_charge_fixed numeric(10,2) DEFAULT 0,
    cod_charge_pct numeric(5,2) DEFAULT 0,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    seller_id uuid
);


ALTER TABLE public.rate_cards OWNER TO mozo_admin;

--
-- Name: referral_transactions; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.referral_transactions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    referral_id uuid NOT NULL,
    order_id uuid,
    order_freight numeric(10,2) NOT NULL,
    commission numeric(10,2) NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.referral_transactions OWNER TO mozo_admin;

--
-- Name: referrals; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.referrals (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    referrer_id uuid NOT NULL,
    referred_id uuid,
    referral_code character varying(20) NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying,
    commission_pct numeric(5,2) DEFAULT 2.00,
    total_orders integer DEFAULT 0,
    total_commission numeric(12,2) DEFAULT 0,
    paid_commission numeric(12,2) DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    activated_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.referrals OWNER TO mozo_admin;

--
-- Name: refresh_tokens; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.refresh_tokens (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid,
    token_hash text NOT NULL,
    device_info jsonb,
    ip_address character varying(64),
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.refresh_tokens OWNER TO mozo_admin;

--
-- Name: security_logs; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.security_logs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    event public.security_event NOT NULL,
    ip_address character varying(50),
    device_fp character varying(255),
    metadata jsonb DEFAULT '{}'::jsonb,
    severity character varying(20) DEFAULT 'info'::character varying,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.security_logs OWNER TO mozo_admin;

--
-- Name: security_settings; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.security_settings (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    rule_key character varying(100) NOT NULL,
    rule_name character varying(200) NOT NULL,
    is_enabled boolean DEFAULT true,
    threshold jsonb DEFAULT '{}'::jsonb,
    action character varying(50) DEFAULT 'flag'::character varying,
    description text,
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.security_settings OWNER TO mozo_admin;

--
-- Name: shipments; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.shipments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    order_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    store_id uuid,
    awb_number character varying(100),
    courier_id uuid,
    courier_name character varying(100),
    courier_code character varying(50),
    status character varying(50) DEFAULT 'booked'::character varying,
    label_url text,
    booked_via character varying(50) DEFAULT 'dashboard'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.shipments OWNER TO mozo_admin;

--
-- Name: smtp_configs; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.smtp_configs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(100) DEFAULT 'Default'::character varying NOT NULL,
    host character varying(255) NOT NULL,
    port integer DEFAULT 587 NOT NULL,
    secure boolean DEFAULT false,
    username character varying(255) NOT NULL,
    password_encrypted text NOT NULL,
    from_email character varying(255) NOT NULL,
    from_name character varying(255) DEFAULT 'Mozopost'::character varying NOT NULL,
    is_active boolean DEFAULT true,
    is_default boolean DEFAULT false,
    last_tested_at timestamp with time zone,
    test_status character varying(50),
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.smtp_configs OWNER TO mozo_admin;

--
-- Name: staff_roles; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.staff_roles (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(100) NOT NULL,
    display_name character varying(100) NOT NULL,
    permissions jsonb DEFAULT '[]'::jsonb NOT NULL,
    description text,
    is_system boolean DEFAULT false,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.staff_roles OWNER TO mozo_admin;

--
-- Name: store_integrations; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.store_integrations (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    platform public.store_platform NOT NULL,
    store_name character varying(255) NOT NULL,
    store_url text NOT NULL,
    api_key_encrypted text,
    api_secret_encrypted text,
    access_token_encrypted text,
    sync_interval_min integer DEFAULT 15,
    auto_sync boolean DEFAULT true,
    import_pending boolean DEFAULT true,
    import_prepaid boolean DEFAULT true,
    import_cod boolean DEFAULT true,
    push_tracking boolean DEFAULT true,
    push_awb boolean DEFAULT true,
    status public.sync_status DEFAULT 'idle'::public.sync_status,
    is_active boolean DEFAULT true,
    last_sync_at timestamp with time zone,
    last_sync_orders integer DEFAULT 0,
    last_error text,
    total_imported integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    webhook_registered boolean DEFAULT false,
    uuid uuid DEFAULT public.uuid_generate_v4(),
    refresh_token_encrypted text,
    expires_at timestamp with time zone
);


ALTER TABLE public.store_integrations OWNER TO mozo_admin;

--
-- Name: store_sync_logs; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.store_sync_logs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    store_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    status character varying(20) NOT NULL,
    orders_imported integer DEFAULT 0,
    orders_failed integer DEFAULT 0,
    error_message text,
    started_at timestamp with time zone DEFAULT now(),
    completed_at timestamp with time zone
);


ALTER TABLE public.store_sync_logs OWNER TO mozo_admin;

--
-- Name: tenants; Type: TABLE; Schema: public; Owner: abhiradadiya
--

CREATE TABLE public.tenants (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.tenants OWNER TO abhiradadiya;

--
-- Name: ticket_seq; Type: SEQUENCE; Schema: public; Owner: mozo_admin
--

CREATE SEQUENCE public.ticket_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.ticket_seq OWNER TO mozo_admin;

--
-- Name: tickets; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.tickets (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    ticket_number character varying(30),
    seller_id uuid,
    order_id uuid,
    type character varying(50) NOT NULL,
    subject character varying(500) NOT NULL,
    description text,
    priority public.ticket_priority DEFAULT 'medium'::public.ticket_priority,
    status public.ticket_status DEFAULT 'open'::public.ticket_status,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    attachment_url text
);


ALTER TABLE public.tickets OWNER TO mozo_admin;

--
-- Name: tracking_events; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.tracking_events (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    order_id uuid,
    status public.order_status,
    location character varying(255),
    description text,
    event_timestamp timestamp with time zone DEFAULT now() NOT NULL,
    source character varying(50) DEFAULT 'mock'::character varying,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.tracking_events OWNER TO mozo_admin;

--
-- Name: wallet_transactions; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.wallet_transactions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    wallet_id uuid,
    type public.wallet_txn_type NOT NULL,
    amount numeric(12,2) NOT NULL,
    balance_before numeric(15,2) NOT NULL,
    balance_after numeric(15,2) NOT NULL,
    order_id uuid,
    description text NOT NULL,
    payment_gateway_txn_id character varying(255),
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.wallet_transactions OWNER TO mozo_admin;

--
-- Name: warehouses; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.warehouses (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid,
    name character varying(255) NOT NULL,
    contact_name character varying(255),
    contact_phone character varying(20),
    address_line1 text NOT NULL,
    city character varying(100) NOT NULL,
    state character varying(100) NOT NULL,
    pincode character varying(10) NOT NULL,
    is_default boolean DEFAULT false,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.warehouses OWNER TO mozo_admin;

--
-- Name: weight_dispute_events; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.weight_dispute_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dispute_id uuid NOT NULL,
    event_type character varying(50) NOT NULL,
    description text,
    user_type character varying(20),
    user_id uuid,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.weight_dispute_events OWNER TO mozo_admin;

--
-- Name: weight_disputes; Type: TABLE; Schema: public; Owner: mozo_admin
--

CREATE TABLE public.weight_disputes (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    seller_id uuid NOT NULL,
    order_id uuid NOT NULL,
    courier_id uuid,
    seller_weight_gm integer NOT NULL,
    volumetric_weight_gm integer,
    courier_weight_gm integer NOT NULL,
    charged_weight_gm integer NOT NULL,
    difference_gm integer NOT NULL,
    difference_pct numeric(6,2) NOT NULL,
    seller_charged_amount numeric(10,2) NOT NULL,
    disputed_amount numeric(10,2) NOT NULL,
    status public.weight_dispute_status DEFAULT 'open'::public.weight_dispute_status NOT NULL,
    reason public.weight_dispute_reason DEFAULT 'wrong_weight'::public.weight_dispute_reason NOT NULL,
    seller_remarks text,
    admin_remarks text,
    product_images text[],
    packaging_images text[],
    packing_video_url text,
    invoice_url text,
    approved_refund_amount numeric(10,2),
    refunded_at timestamp with time zone,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    auto_flagged boolean DEFAULT false,
    escalated boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    proof_video_url text,
    proof_image_urls jsonb DEFAULT '[]'::jsonb
);


ALTER TABLE public.weight_disputes OWNER TO mozo_admin;

--
-- Name: weight_dispute_summary; Type: VIEW; Schema: public; Owner: mozo_admin
--

CREATE VIEW public.weight_dispute_summary AS
 SELECT wd.id,
    s.business_name,
    o.mozopost_order_id,
    o.awb_number,
    c.name AS courier_name,
    wd.seller_weight_gm,
    wd.courier_weight_gm,
    wd.difference_gm,
    wd.difference_pct,
    wd.disputed_amount,
    wd.approved_refund_amount,
    wd.status,
    wd.auto_flagged,
    wd.created_at
   FROM (((public.weight_disputes wd
     JOIN public.sellers s ON ((s.id = wd.seller_id)))
     JOIN public.orders o ON ((o.id = wd.order_id)))
     LEFT JOIN public.couriers c ON ((c.id = wd.courier_id)))
  ORDER BY wd.created_at DESC;


ALTER VIEW public.weight_dispute_summary OWNER TO mozo_admin;

--
-- Name: admin_impersonation_logs id; Type: DEFAULT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.admin_impersonation_logs ALTER COLUMN id SET DEFAULT nextval('public.admin_impersonation_logs_id_seq'::regclass);


--
-- Data for Name: address_translations; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.address_translations (id, order_id, seller_id, original_address, original_city, original_state, original_pincode, detected_language, detection_confidence, translated_address, translated_city, translated_state, translated_pincode, translation_confidence, translation_provider, status, seller_edited, final_address, final_city, final_state, approved_by, approved_at, rejection_reason, created_at, updated_at) FROM stdin;
a00c5c82-5ad3-472e-8d24-e757d1024751	\N	62d61b1b-eccb-4a61-931e-84fa48fc66c6	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-24 18:50:48.556425+05:30	2026-06-24 18:50:48.556425+05:30
99390e8f-39fa-47f0-87e2-0576f48ff346	\N	62d61b1b-eccb-4a61-931e-84fa48fc66c6	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-24 18:50:48.556425+05:30	2026-06-24 18:50:48.556425+05:30
4f353d72-1a29-4cd7-accc-807e79628584	\N	62d61b1b-eccb-4a61-931e-84fa48fc66c6	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-24 18:50:48.556425+05:30	2026-06-24 18:50:48.556425+05:30
ff52f39f-e738-4506-a57e-6945c89df085	\N	62d61b1b-eccb-4a61-931e-84fa48fc66c6	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-24 18:51:12.099162+05:30	2026-06-24 18:51:12.099162+05:30
14c6b4bc-8608-43e3-85c8-1c03e664ea03	\N	62d61b1b-eccb-4a61-931e-84fa48fc66c6	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-24 18:51:12.099162+05:30	2026-06-24 18:51:12.099162+05:30
fe154550-9c2c-439e-bec8-67ed8c7ea984	\N	62d61b1b-eccb-4a61-931e-84fa48fc66c6	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-24 18:51:12.099162+05:30	2026-06-24 18:51:12.099162+05:30
f05041d0-27ea-4dca-9762-02eb4bd9edce	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-26 15:25:52.524665+05:30	2026-06-26 15:25:52.524665+05:30
4301bc35-771c-4ecb-9f88-fbb05753450f	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-26 15:25:52.524665+05:30	2026-06-26 15:25:52.524665+05:30
90837367-348e-4562-af72-2710e5a2535b	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-26 15:25:52.524665+05:30	2026-06-26 15:25:52.524665+05:30
316ba20e-23b7-4d3f-b841-9850caddc56c	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-26 17:08:05.814712+05:30	2026-06-26 17:08:05.814712+05:30
aa93415b-206a-488f-ae20-0934dc7400d0	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-26 17:08:05.814712+05:30	2026-06-26 17:08:05.814712+05:30
f6257ef9-2be7-4810-b2db-df98a1fece1e	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-26 17:08:05.814712+05:30	2026-06-26 17:08:05.814712+05:30
687f2a5b-121d-472d-a3bd-5f3daf94ffcf	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-28 00:55:05.686443+05:30	2026-06-28 00:55:05.686443+05:30
20ded748-c8d7-4aaf-a20c-3eba5c5972c2	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-28 00:55:05.686443+05:30	2026-06-28 00:55:05.686443+05:30
bf84cbd6-a105-4e28-8e23-ae144b37cadb	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-28 00:55:05.686443+05:30	2026-06-28 00:55:05.686443+05:30
717bb095-8ff9-4e03-9605-b1d6bb24ffbe	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-28 23:34:55.796087+05:30	2026-06-28 23:34:55.796087+05:30
5d0fbb2e-0ade-45bc-9025-4f9d6e70bd8e	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-28 23:34:55.796087+05:30	2026-06-28 23:34:55.796087+05:30
7c948375-d188-4010-b222-58601ef1826f	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-28 23:34:55.796087+05:30	2026-06-28 23:34:55.796087+05:30
010ed84a-afb0-42ca-9a4f-154c1d633cd5	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-29 00:24:12.957533+05:30	2026-06-29 00:24:12.957533+05:30
4ec7fef0-cfcf-40a4-818a-99fe0821e8cc	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-06-29 00:24:12.957533+05:30	2026-06-29 00:24:12.957533+05:30
6e50d1e0-1bbf-4539-9ced-6502e558057e	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-06-29 00:24:12.957533+05:30	2026-06-29 00:24:12.957533+05:30
2a1bfb72-4370-4e7d-8eef-0cf1c8c94dde	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	ઓ-12, ગોધ઼ ઉઘ઼ઝ, ઓ-ઑ-1, ઓ ઓ ઓ ઓ	ਸੂਰਤ	ਗੁਜਰਾਤ	395001	gujarati	94.50	O-12, Green Park Society, Varachha Road	Surat	Gujarat	395001	91.20	google	pending	f	\N	\N	\N	\N	\N	\N	2026-07-16 13:49:54.667399+05:30	2026-07-16 13:49:54.667399+05:30
1653f3bb-0070-4deb-b3fe-781b7b41f80c	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	23, அண்ணா நகர், முதல் தெரு	சென்னை	தமிழ்நாடு	600040	tamil	97.10	23, Anna Nagar, First Street	Chennai	Tamil Nadu	600040	95.80	google	approved	f	\N	\N	\N	\N	\N	\N	2026-07-16 13:49:54.667399+05:30	2026-07-16 13:49:54.667399+05:30
f0431401-a854-416f-9096-0e91e47cc473	\N	193e566f-5994-49b9-9dab-3165f43d0bb0	मकान नं 45, शांति नगर, मेन रोड	जयपुर	राजस्थान	302001	hindi	98.20	House No. 45, Shanti Nagar, Main Road	Jaipur	Rajasthan	302001	97.00	google	pending	f	\N	\N	\N	\N	\N	\N	2026-07-16 13:49:54.667399+05:30	2026-07-16 13:49:54.667399+05:30
\.


--
-- Data for Name: admin_impersonation_logs; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.admin_impersonation_logs (id, admin_email, admin_user_id, seller_id, created_at) FROM stdin;
1	admin@demo.com	653787d1-1959-4534-966a-fbba82665456	307191e1-b0ac-4586-937c-ca8299f841b0	2026-07-22 03:08:32.237612
2	admin@demo.com	653787d1-1959-4534-966a-fbba82665456	62d61b1b-eccb-4a61-931e-84fa48fc66c6	2026-07-28 21:46:11.831595
\.


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.audit_logs (id, user_id, action, entity_type, entity_id, metadata, created_at) FROM stdin;
06dfef08-9750-4539-8315-ebf186924074	653787d1-1959-4534-966a-fbba82665456	SEED_CREATED	demo_data	\N	{"note": "Initial demo data seeded", "orders": 8, "sellers": 2}	2026-06-23 10:05:50.732928+05:30
42ec0841-e4c6-4620-91ca-54ea09ddf924	653787d1-1959-4534-966a-fbba82665456	KYC_APPROVED	seller	\N	{"business": "Arjun Textiles", "seller_id": "62d61b1b-eccb-4a61-931e-84fa48fc66c6"}	2026-06-23 10:05:50.732928+05:30
d64735d1-4517-4fc8-a5a1-b0bdff96d951	653787d1-1959-4534-966a-fbba82665456	KYC_APPROVED	seller	\N	{"business": "Riya Fashion", "seller_id": "193e566f-5994-49b9-9dab-3165f43d0bb0"}	2026-06-23 10:05:50.732928+05:30
cd83969a-7cc4-4969-bdc2-0443f72f5b3b	653787d1-1959-4534-966a-fbba82665456	CREDIT_ASSIGNED	credit_facility	\N	{"cycle": "D1", "limit": 50000, "seller_id": "193e566f-5994-49b9-9dab-3165f43d0bb0"}	2026-06-23 10:05:50.732928+05:30
\.


--
-- Data for Name: blacklist; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.blacklist (id, type, value, reason, added_by, is_active, created_at) FROM stdin;
7d260077-1ee6-4f5f-8ef9-a49abc6b63f6	mobile	9999999999	Known fake/test number	\N	t	2026-06-24 18:50:48.527447+05:30
9c5ea2b4-e930-438f-a32f-07685c866f12	mobile	8888888888	Known fake/test number	\N	t	2026-06-24 18:50:48.527447+05:30
4eef679b-bad3-43b7-a053-413849ea85cc	mobile	7777777777	Known fake/test number	\N	t	2026-06-24 18:50:48.527447+05:30
f48c7b7d-6297-4c8c-a2c2-38c81673a8f9	mobile	6666666666	Known fake/test number	\N	t	2026-06-24 18:50:48.527447+05:30
90453efc-605c-4bec-ad6d-0bb28352eabd	mobile	1111111111	Known fake/test number	\N	t	2026-06-24 18:50:48.527447+05:30
1e2ca2b0-a8ff-431d-b923-0644918d4581	mobile	0000000000	Known fake/test number	\N	t	2026-06-24 18:50:48.527447+05:30
dd41581a-0d79-473b-94a4-2afacac8f6da	mobile	1234567890	Common test sequence	\N	t	2026-06-24 18:50:48.527447+05:30
\.


--
-- Data for Name: cod_remittances; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.cod_remittances (id, seller_id, total_orders, total_cod_amount, net_amount, payment_cycle, due_date, status, settled_at, created_at, utr_number, payment_mode, bank_reference, settled_by, gross_amount, wallet_due, credit_used, adjustments) FROM stdin;
49ccd4e8-c8d6-40a6-9e92-634161c564dd	62d61b1b-eccb-4a61-931e-84fa48fc66c6	48	57600.00	57600.00	D2	2026-06-09	settled	\N	2026-06-23 10:05:50.732928+05:30	\N	neft	\N	\N	57600.00	0.00	0.00	0.00
42f5f618-d9b7-42b7-a64e-a68c41fe7074	62d61b1b-eccb-4a61-931e-84fa48fc66c6	12	14400.00	14400.00	D2	2026-06-25	settled	2026-06-30 17:47:00.819781+05:30	2026-06-23 10:05:50.732928+05:30	hhhhhhhhhhhhhhhh	neft	\N	\N	14400.00	0.00	0.00	0.00
301a9495-f709-482e-8937-96cf04bf0459	193e566f-5994-49b9-9dab-3165f43d0bb0	30	75000.00	75000.00	D1	2026-06-24	settled	2026-07-01 02:07:26.567937+05:30	2026-06-23 10:05:50.732928+05:30	11	neft	\N	\N	75000.00	0.00	0.00	0.00
6b652008-b55b-4cf8-8df5-8d4364511b2f	62d61b1b-eccb-4a61-931e-84fa48fc66c6	0	0.00	238000.00	D2	2026-07-02	settled	2026-07-02 01:54:36.652724+05:30	2026-07-02 01:51:35.535193+05:30	AAAAAAA2026CITIHDFC	NEFT	\N	\N	288000.00	0.00	50000.00	0.00
\.


--
-- Data for Name: courier_credentials; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.courier_credentials (id, courier_id, environment, api_key_encrypted, api_secret_encrypted, extra_encrypted, is_active, last_tested_at, test_status, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: courier_serviceability; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.courier_serviceability (id, courier_id, pincode, supports_delivery, supports_cod) FROM stdin;
befdab9b-a823-4747-8c17-bf95223c234e	ebbc470f-0e63-472a-91bb-5be52cdac3fa	394230	t	t
81401ab2-46b8-44f9-bf36-a980d19817d0	ebbc470f-0e63-472a-91bb-5be52cdac3fa	400013	t	t
86816ebf-d9ce-4f49-84d7-7bdea97e86d8	ebbc470f-0e63-472a-91bb-5be52cdac3fa	400001	t	t
86bc16f7-6dcf-44fc-a169-1fe144525e07	ebbc470f-0e63-472a-91bb-5be52cdac3fa	411001	t	t
469a697c-3b44-47a3-8d24-b6206e8311dc	ebbc470f-0e63-472a-91bb-5be52cdac3fa	560001	t	t
1a82e9ec-67e0-4256-99ad-fdde57b7a8c3	ebbc470f-0e63-472a-91bb-5be52cdac3fa	110001	t	t
2314eb88-3a06-4e57-ae5f-c0af5a21ca0b	ebbc470f-0e63-472a-91bb-5be52cdac3fa	600001	t	t
0c792a00-d1cf-40b4-8449-ca419dfd1443	ebbc470f-0e63-472a-91bb-5be52cdac3fa	500001	t	t
0b29b0bc-c8f7-47b6-87c0-2420ed9b6c2b	ebbc470f-0e63-472a-91bb-5be52cdac3fa	700001	t	t
1784bc80-aca1-47db-a9ff-0cb743d4a6eb	ebbc470f-0e63-472a-91bb-5be52cdac3fa	380001	t	t
83f62bd7-3a69-44e2-bf54-2373a824a82d	ebbc470f-0e63-472a-91bb-5be52cdac3fa	302001	t	t
0e3912d3-baf0-411e-ae2b-8af52461bddb	ebbc470f-0e63-472a-91bb-5be52cdac3fa	226001	t	t
26c14bcb-cea6-41cb-98c5-6bae78dceaa7	252f894e-f9e6-47ea-b7b6-27c19a01fb17	394230	t	t
5d9dfeb7-8a1a-430c-bd40-9a95ba63494a	252f894e-f9e6-47ea-b7b6-27c19a01fb17	400013	t	t
7676dd31-cdb0-42bd-bd25-6906a3c3fb51	252f894e-f9e6-47ea-b7b6-27c19a01fb17	400001	t	t
cd04ca3b-3b39-4ce7-a4fa-a9b04fe04f31	252f894e-f9e6-47ea-b7b6-27c19a01fb17	411001	t	t
3df771d6-53bd-465c-ac1e-23015a4bb432	252f894e-f9e6-47ea-b7b6-27c19a01fb17	560001	t	t
453e35db-8173-44c4-aab8-4a0f582b0391	252f894e-f9e6-47ea-b7b6-27c19a01fb17	110001	t	t
8b4b1f73-ac4e-4f73-8014-2f2d88d39154	252f894e-f9e6-47ea-b7b6-27c19a01fb17	600001	t	t
6266ae7c-ee21-426d-95f0-d0333177fac8	252f894e-f9e6-47ea-b7b6-27c19a01fb17	500001	t	t
36fc43e8-6b70-49ad-bfda-fc13fc1884c6	252f894e-f9e6-47ea-b7b6-27c19a01fb17	700001	t	t
3290bab8-7f91-4c2f-9e13-272de30714ba	252f894e-f9e6-47ea-b7b6-27c19a01fb17	380001	t	t
452c0d35-846b-4c49-b108-546c2b4a709b	252f894e-f9e6-47ea-b7b6-27c19a01fb17	302001	t	t
e692e893-fae4-4004-936a-d56412b60eaf	252f894e-f9e6-47ea-b7b6-27c19a01fb17	226001	t	t
156ac4ca-425a-4f8e-b0d6-0860ee969967	24959a43-1264-461c-ae8a-fa14e5517ea9	394230	t	t
fa3462fb-492b-457c-920b-965d610037f3	24959a43-1264-461c-ae8a-fa14e5517ea9	400013	t	t
71a6967f-8e66-46e2-ac62-c60bc5bacdfc	24959a43-1264-461c-ae8a-fa14e5517ea9	400001	t	t
5b4313fb-af1a-479d-941d-eb72cd96638d	24959a43-1264-461c-ae8a-fa14e5517ea9	411001	t	t
06ac9554-51fc-4b1e-b25b-a4c06af9e21a	24959a43-1264-461c-ae8a-fa14e5517ea9	560001	t	t
5bea9287-80aa-45f5-b429-d62bc0eca0a2	24959a43-1264-461c-ae8a-fa14e5517ea9	110001	t	t
ce67cc0a-c2eb-4902-bb3e-c74da45586f8	24959a43-1264-461c-ae8a-fa14e5517ea9	600001	t	t
6a6b4ab2-f234-42e3-a947-29d5d397c319	24959a43-1264-461c-ae8a-fa14e5517ea9	500001	t	t
b339cab4-a771-4d0a-8935-37be4dd9e591	24959a43-1264-461c-ae8a-fa14e5517ea9	700001	t	t
e5ea85dc-c12a-497f-b209-b80a6c40758e	24959a43-1264-461c-ae8a-fa14e5517ea9	380001	t	t
6d27f762-f705-42d4-8514-64f59ba7e1bd	24959a43-1264-461c-ae8a-fa14e5517ea9	302001	t	t
5f5ca6c2-ac74-4991-a6ca-a221f8890556	24959a43-1264-461c-ae8a-fa14e5517ea9	226001	t	t
8ddd8ee2-8000-4f8f-b497-6ef4bf08c01f	ebbc470f-0e63-472a-91bb-5be52cdac3fa	394101	t	t
b2e3d38b-ce93-4e75-b36d-40ab8c0f2d18	252f894e-f9e6-47ea-b7b6-27c19a01fb17	394101	t	t
0d946379-20c2-41ff-847c-87d49f61afce	24959a43-1264-461c-ae8a-fa14e5517ea9	394101	t	t
\.


--
-- Data for Name: couriers; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.couriers (id, name, code, status, supports_cod, supports_prepaid, priority, is_mock, created_at) FROM stdin;
252f894e-f9e6-47ea-b7b6-27c19a01fb17	XpressBees	xpressbees	active	t	t	75	t	2026-06-23 10:05:50.726236+05:30
24959a43-1264-461c-ae8a-fa14e5517ea9	Ekart	ekart	active	t	t	68	t	2026-06-23 10:05:50.726236+05:30
ebbc470f-0e63-472a-91bb-5be52cdac3fa	Delhivery	delhivery	active	t	t	90	t	2026-06-23 10:05:50.726236+05:30
\.


--
-- Data for Name: credit_facilities; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.credit_facilities (id, seller_id, credit_limit, status, billing_cycle, auto_block_at_limit, alert_threshold_pct, assigned_by, assigned_at, created_at, updated_at) FROM stdin;
506f39f5-3de9-4690-805c-0bbdeaf6d830	193e566f-5994-49b9-9dab-3165f43d0bb0	50000.00	active	D1	t	80	653787d1-1959-4534-966a-fbba82665456	2026-06-23 10:05:50.732928+05:30	2026-06-23 10:05:50.732928+05:30	2026-06-23 10:05:50.732928+05:30
\.


--
-- Data for Name: credit_transactions; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.credit_transactions (id, credit_facility_id, seller_id, order_id, type, amount, outstanding_before, outstanding_after, description, created_at) FROM stdin;
265dc70d-d458-4892-a2e4-7ffead4d9cc8	506f39f5-3de9-4690-805c-0bbdeaf6d830	193e566f-5994-49b9-9dab-3165f43d0bb0	\N	utilized	2400.00	0.00	2400.00	Bulk freight for 20 orders (auto-allocated on credit)	2026-06-23 10:05:50.732928+05:30
\.


--
-- Data for Name: email_logs; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.email_logs (id, smtp_config_id, template_id, to_email, to_name, subject, status, error_message, seller_id, order_id, sent_at, opened_at, created_at) FROM stdin;
\.


--
-- Data for Name: email_templates; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.email_templates (id, event, subject, body_html, body_text, is_active, variables, created_at, updated_at) FROM stdin;
b79304f4-2c1b-4d9b-961d-3700ed8bdd87	order_booked	[{{order_id}}] Your shipment has been booked	<p>Hi {{seller_name}},</p><p>Your shipment <strong>{{order_id}}</strong> has been booked with <strong>{{courier_name}}</strong>.</p><p>AWB: <strong>{{awb_number}}</strong></p><p>Consignee: {{consignee_name}}, {{consignee_city}}</p>	\N	t	["order_id", "seller_name", "courier_name", "awb_number", "consignee_name", "consignee_city"]	2026-06-24 18:50:48.490378+05:30	2026-06-24 18:50:48.490378+05:30
a84daca2-fcda-4853-badf-fd3a16699d7f	order_delivered	[{{order_id}}] Delivered successfully ✓	<p>Hi {{seller_name}},</p><p>Order <strong>{{order_id}}</strong> has been delivered to <strong>{{consignee_name}}</strong> in {{consignee_city}}.</p>	\N	t	["order_id", "seller_name", "consignee_name", "consignee_city"]	2026-06-24 18:50:48.490378+05:30	2026-06-24 18:50:48.490378+05:30
ca302176-24e7-4642-8129-32ca75433c24	order_rto	[{{order_id}}] RTO Initiated	<p>Hi {{seller_name}},</p><p>Order <strong>{{order_id}}</strong> has been marked for return. Reason: {{rto_reason}}.</p>	\N	t	["order_id", "seller_name", "rto_reason"]	2026-06-24 18:50:48.490378+05:30	2026-06-24 18:50:48.490378+05:30
0c2e5ed7-8e2f-4b9f-ba3f-bb8d773bbb0a	wallet_low_balance	Wallet balance low — ₹{{balance}} remaining	<p>Hi {{seller_name}},</p><p>Your Mozopost wallet balance is low: <strong>₹{{balance}}</strong>. Please recharge to continue shipping without interruptions.</p>	\N	t	["seller_name", "balance"]	2026-06-24 18:50:48.490378+05:30	2026-06-24 18:50:48.490378+05:30
5d3532be-10b1-43ac-83eb-f3abbaad1a77	cod_remittance	COD Remittance ₹{{amount}} — UTR: {{utr}}	<p>Hi {{seller_name}},</p><p>Your COD remittance of <strong>₹{{amount}}</strong> has been processed.</p><p>UTR: <strong>{{utr}}</strong></p>	\N	t	["seller_name", "amount", "utr"]	2026-06-24 18:50:48.490378+05:30	2026-06-24 18:50:48.490378+05:30
58dc919e-8d14-4c25-952b-72d5b3c430b4	kyc_approved	KYC Verified — Welcome to Mozopost!	<p>Hi {{seller_name}},</p><p>Your KYC verification has been approved. Your account is now fully active.</p>	\N	t	["seller_name"]	2026-06-24 18:50:48.490378+05:30	2026-06-24 18:50:48.490378+05:30
\.


--
-- Data for Name: future_cod_requests; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.future_cod_requests (id, seller_id, requested_amt, approved_amt, status, fee_pct, fee_amount, net_amount, admin_notes, reviewed_by, reviewed_at, disbursed_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: global_settings; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.global_settings (key, value, updated_at) FROM stdin;
default_payment_cycle	"D2"	2026-06-23 10:05:50.731959+05:30
wallet_minimum_balance	0	2026-06-23 10:05:50.731959+05:30
low_balance_alert	500	2026-06-23 10:05:50.731959+05:30
gst_rate	18	2026-06-23 10:05:50.731959+05:30
max_bulk_upload_rows	500	2026-06-23 10:05:50.731959+05:30
weight_dispute_auto_flag_pct	20	2026-06-23 10:05:50.731959+05:30
credit_default_billing_cycle	"D2"	2026-06-23 10:05:50.731959+05:30
\.


--
-- Data for Name: label_courier_templates; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.label_courier_templates (id, seller_id, courier_code, template_id, created_at, updated_at) FROM stdin;
528730af-5d84-4a33-b7b9-d0b7fa0b9da2	62d61b1b-eccb-4a61-931e-84fa48fc66c6	XPRESSBEES	6	2026-07-17 01:50:11.552252+05:30	2026-07-17 01:50:21.179179+05:30
\.


--
-- Data for Name: label_settings; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.label_settings (id, seller_id, show_logo, show_brand_name, show_gst, show_return_addr, label_size, template_id, logo_url, brand_name, return_address, created_at, updated_at, show_mobile, label_image_url) FROM stdin;
4da0099c-aac7-4232-820e-71319272eff3	62d61b1b-eccb-4a61-931e-84fa48fc66c6	t	t	f	t	4x6	3	\N	Arjun Textiles Pvt Ltd	Plot 14, GIDC Sachin, Surat, Gujarat - 394230	2026-06-25 10:13:54.665676+05:30	2026-07-17 01:51:37.893096+05:30	t	/uploads/bfb256bb-8f70-48b2-9c6d-2b824561b74d.png
\.


--
-- Data for Name: margin_settings; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.margin_settings (id, seller_id, courier_id, margin_type, margin_value, is_active, created_at) FROM stdin;
29a71ccc-40e2-4555-b4f9-ea1cb227d436	\N	\N	fixed	5.00	t	2026-06-23 10:05:50.729635+05:30
\.


--
-- Data for Name: merchant_courier_access; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.merchant_courier_access (id, seller_id, courier_id, is_enabled, priority) FROM stdin;
8219415e-22ba-4fe8-a341-0cf4f8964f3b	193e566f-5994-49b9-9dab-3165f43d0bb0	ebbc470f-0e63-472a-91bb-5be52cdac3fa	t	90
12e531a3-4fb5-4814-b13f-ed15305da4f8	e321ac05-a875-4a51-af48-0505e0e3c0e5	ebbc470f-0e63-472a-91bb-5be52cdac3fa	t	90
05e96ade-ed53-4dbd-bfa8-760d6e990ef8	193e566f-5994-49b9-9dab-3165f43d0bb0	252f894e-f9e6-47ea-b7b6-27c19a01fb17	t	75
b075a4c5-19c8-4a55-a724-cb2cc8cd9277	e321ac05-a875-4a51-af48-0505e0e3c0e5	252f894e-f9e6-47ea-b7b6-27c19a01fb17	t	75
be3e7a66-9eed-4235-b85d-abd48e43b61c	193e566f-5994-49b9-9dab-3165f43d0bb0	24959a43-1264-461c-ae8a-fa14e5517ea9	t	68
d8de5670-5070-4b08-9df3-cfb2df8a8f34	e321ac05-a875-4a51-af48-0505e0e3c0e5	24959a43-1264-461c-ae8a-fa14e5517ea9	t	68
1d7ce2c6-4c8e-40ae-9653-138bd9724b60	62d61b1b-eccb-4a61-931e-84fa48fc66c6	252f894e-f9e6-47ea-b7b6-27c19a01fb17	t	1
51725f30-9933-4d69-a07c-5666021d8859	62d61b1b-eccb-4a61-931e-84fa48fc66c6	ebbc470f-0e63-472a-91bb-5be52cdac3fa	f	2
17870844-3baf-4e37-9a5d-fd312ba88698	62d61b1b-eccb-4a61-931e-84fa48fc66c6	24959a43-1264-461c-ae8a-fa14e5517ea9	f	3
f0909758-5a21-4336-9d6b-20d00aefaee0	307191e1-b0ac-4586-937c-ca8299f841b0	252f894e-f9e6-47ea-b7b6-27c19a01fb17	t	50
3fbffeb2-5db3-49d5-a33d-689f595384e8	307191e1-b0ac-4586-937c-ca8299f841b0	24959a43-1264-461c-ae8a-fa14e5517ea9	t	50
d954bd99-29b2-48b5-a887-3a5d5a135c73	307191e1-b0ac-4586-937c-ca8299f841b0	ebbc470f-0e63-472a-91bb-5be52cdac3fa	t	50
\.


--
-- Data for Name: merchant_risk_scores; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.merchant_risk_scores (id, seller_id, risk_score, risk_level, merchant_level, flags, last_evaluated_at, updated_at) FROM stdin;
\.


--
-- Data for Name: ndr_records; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.ndr_records (id, order_id, attempt_number, ndr_reason, ndr_at, action_taken, action_at, resolved_at, created_at) FROM stdin;
\.


--
-- Data for Name: notification_rules; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.notification_rules (id, event, send_to, is_active, created_at) FROM stdin;
f2af6d34-e425-468b-93d3-026d59933994	order_booked	seller	t	2026-06-24 18:50:48.490378+05:30
f4fe98d6-0151-4b53-a6fa-7d1cf40f163b	order_delivered	seller	t	2026-06-24 18:50:48.490378+05:30
4b24c02f-6408-451a-8241-a24749eb4747	order_rto	seller	t	2026-06-24 18:50:48.490378+05:30
82595c07-f51f-4e61-85bf-7112969944cd	order_ndr	seller	t	2026-06-24 18:50:48.490378+05:30
b9adf741-335c-4b07-9f97-458c087ccd44	wallet_low_balance	seller	t	2026-06-24 18:50:48.490378+05:30
d38297f0-d3c3-42dd-a57a-9ee29e726d3c	cod_remittance	seller	t	2026-06-24 18:50:48.490378+05:30
6e309c41-e0d9-43e1-b5f6-a48e838db2e7	kyc_approved	seller	t	2026-06-24 18:50:48.490378+05:30
b1f0d64d-5e44-427c-bc1a-65e9d1a603fe	weight_dispute_raised	admin	t	2026-06-24 18:50:48.490378+05:30
51c91afc-4e66-42f9-8c84-6f7958b520a8	bulk_upload_complete	seller	t	2026-06-24 18:50:48.490378+05:30
f0867489-5906-4aec-bd26-23a73dd6b71e	pickup_confirmed	seller	t	2026-06-24 18:50:48.490378+05:30
32dc62c5-b0c5-4eb1-bdb2-5a46f45afce0	order_booked	seller	t	2026-06-24 18:51:12.091197+05:30
4768ac4f-7754-4488-88c6-fc629b867852	order_delivered	seller	t	2026-06-24 18:51:12.091197+05:30
eeeaf79c-5cd6-43af-ad6a-20e855439827	order_rto	seller	t	2026-06-24 18:51:12.091197+05:30
1a33d771-8024-4707-94ed-2e0c0111b584	order_ndr	seller	t	2026-06-24 18:51:12.091197+05:30
b81d395a-9a95-4860-aea8-99bd3bb8ac09	wallet_low_balance	seller	t	2026-06-24 18:51:12.091197+05:30
b19af211-2489-4d40-94ba-51294024f36e	cod_remittance	seller	t	2026-06-24 18:51:12.091197+05:30
e10615a5-0159-4b6e-a16e-e78e6fff21da	kyc_approved	seller	t	2026-06-24 18:51:12.091197+05:30
1b45c8de-f97b-4308-adf5-0aeb5c93ab1e	weight_dispute_raised	admin	t	2026-06-24 18:51:12.091197+05:30
c3125255-2267-46fb-a956-16c412cc2e2f	bulk_upload_complete	seller	t	2026-06-24 18:51:12.091197+05:30
956d433b-a7ff-4a94-9a0e-b840f2e62430	pickup_confirmed	seller	t	2026-06-24 18:51:12.091197+05:30
ca92d8e5-5df6-4cc1-a849-24295b42473f	order_booked	seller	t	2026-06-26 15:25:52.502698+05:30
c85f24e5-a87d-48a9-bc4a-2a341ae31c20	order_delivered	seller	t	2026-06-26 15:25:52.502698+05:30
a6532652-6f77-4634-9fe8-e1619db06143	order_rto	seller	t	2026-06-26 15:25:52.502698+05:30
fdbcdd90-3cdf-4750-9666-f8ae070e9e6e	order_ndr	seller	t	2026-06-26 15:25:52.502698+05:30
a88c25aa-9aec-4ba5-836d-8671c98db76f	wallet_low_balance	seller	t	2026-06-26 15:25:52.502698+05:30
f7ee049c-b15d-4c8a-9bb3-127b88a0e783	cod_remittance	seller	t	2026-06-26 15:25:52.502698+05:30
a05d91aa-1bdc-466f-9d9f-57cb163166d7	kyc_approved	seller	t	2026-06-26 15:25:52.502698+05:30
b35eb43f-5393-47c1-8340-dedca3584c4f	weight_dispute_raised	admin	t	2026-06-26 15:25:52.502698+05:30
17bd06ae-32ac-4013-8706-c79af735380b	bulk_upload_complete	seller	t	2026-06-26 15:25:52.502698+05:30
12d1ea67-2c7d-4ddb-83d0-5f654ef6bfb4	pickup_confirmed	seller	t	2026-06-26 15:25:52.502698+05:30
2fba5538-9e2b-4142-a5c9-1fa29330df4a	order_booked	seller	t	2026-06-26 17:08:05.792985+05:30
3db1dc17-8d33-4a71-a47b-f15fdc5dcf30	order_delivered	seller	t	2026-06-26 17:08:05.792985+05:30
29fcd6a3-a016-4e6c-a7fe-fafb660eca64	order_rto	seller	t	2026-06-26 17:08:05.792985+05:30
a743e5e2-e2f8-4519-882a-45f6d3723129	order_ndr	seller	t	2026-06-26 17:08:05.792985+05:30
637e85b3-1477-4aff-8e03-69faef6caa4f	wallet_low_balance	seller	t	2026-06-26 17:08:05.792985+05:30
11568aad-4ed5-4697-b8f4-cb3271b15ff9	cod_remittance	seller	t	2026-06-26 17:08:05.792985+05:30
5791cf47-a88b-4caa-a16d-4e48dad82ce0	kyc_approved	seller	t	2026-06-26 17:08:05.792985+05:30
d0542cc7-ce04-4d47-9597-2b9e773a6215	weight_dispute_raised	admin	t	2026-06-26 17:08:05.792985+05:30
4854b761-198b-40b6-bfd2-08cf3f0ca980	bulk_upload_complete	seller	t	2026-06-26 17:08:05.792985+05:30
ba9267e6-f23d-4d7d-86ae-7c851486c178	pickup_confirmed	seller	t	2026-06-26 17:08:05.792985+05:30
4eadc28e-2da9-499a-805e-42efeb1ad4d1	order_booked	seller	t	2026-06-28 00:55:05.669712+05:30
58bd883e-eb93-46d8-901f-7393a58bd871	order_delivered	seller	t	2026-06-28 00:55:05.669712+05:30
0922ed12-6484-47c1-96c2-09f487e8b429	order_rto	seller	t	2026-06-28 00:55:05.669712+05:30
29c62d19-d677-4506-9b65-ede60bba3afb	order_ndr	seller	t	2026-06-28 00:55:05.669712+05:30
567b9b29-07e9-49d3-91a7-cfbd67f86956	wallet_low_balance	seller	t	2026-06-28 00:55:05.669712+05:30
4f69a1d6-8064-4fe5-803e-5a52fa9b0e98	cod_remittance	seller	t	2026-06-28 00:55:05.669712+05:30
2dd29a9d-d369-422f-a3f9-9fbf71ce2c53	kyc_approved	seller	t	2026-06-28 00:55:05.669712+05:30
a50fd95c-2b45-4005-b424-ce6bc0e2c4a1	weight_dispute_raised	admin	t	2026-06-28 00:55:05.669712+05:30
00ad111d-7c6c-4433-b46b-242d7e2eaee5	bulk_upload_complete	seller	t	2026-06-28 00:55:05.669712+05:30
64fd58de-f6ee-4811-8c42-0c05ebdf24c1	pickup_confirmed	seller	t	2026-06-28 00:55:05.669712+05:30
aa7e4342-b039-4c3a-8858-c25f7df32474	order_booked	seller	t	2026-06-28 23:34:55.774702+05:30
5a152dc7-9d93-4ac9-b337-ede10f5c279e	order_delivered	seller	t	2026-06-28 23:34:55.774702+05:30
be278849-c91f-45cf-9905-6da99ec1d9bb	order_rto	seller	t	2026-06-28 23:34:55.774702+05:30
81756d4b-ed55-4577-ba45-57ecf4c9c303	order_ndr	seller	t	2026-06-28 23:34:55.774702+05:30
74b21489-fda8-485f-a81c-8815dcb58433	wallet_low_balance	seller	t	2026-06-28 23:34:55.774702+05:30
33ae7d91-aa2c-4443-8525-487eddd2cac6	cod_remittance	seller	t	2026-06-28 23:34:55.774702+05:30
5113e48e-95e6-4c03-b2a6-9eccce6d5060	kyc_approved	seller	t	2026-06-28 23:34:55.774702+05:30
1fab3745-cb8d-4a00-a64b-7abab4d5d97b	weight_dispute_raised	admin	t	2026-06-28 23:34:55.774702+05:30
e384c372-8706-44a8-a816-04cdf5f80082	bulk_upload_complete	seller	t	2026-06-28 23:34:55.774702+05:30
6c76fef8-03b1-4f61-b59f-e7db20ee05a0	pickup_confirmed	seller	t	2026-06-28 23:34:55.774702+05:30
3c5e09cd-7bff-41ee-877d-4b2228de520f	order_booked	seller	t	2026-06-29 00:24:12.94596+05:30
5f58471e-e620-4380-9e19-13d479d31ec4	order_delivered	seller	t	2026-06-29 00:24:12.94596+05:30
fbe65ba0-162e-4974-8e74-cb26d63ee3db	order_rto	seller	t	2026-06-29 00:24:12.94596+05:30
53487210-4e91-404a-9f30-18d1d53b4305	order_ndr	seller	t	2026-06-29 00:24:12.94596+05:30
2692cef2-ca02-4919-8e2e-4f722ff98988	wallet_low_balance	seller	t	2026-06-29 00:24:12.94596+05:30
f511aca6-a739-4fab-9bf2-38ef5dd086fc	cod_remittance	seller	t	2026-06-29 00:24:12.94596+05:30
ef0d1993-5f7c-44e0-b249-91a44fda938b	kyc_approved	seller	t	2026-06-29 00:24:12.94596+05:30
e7ce9b08-8058-4f84-915f-73436a357432	weight_dispute_raised	admin	t	2026-06-29 00:24:12.94596+05:30
b3a362ed-66e0-4b9a-8c02-591d76d1d12d	bulk_upload_complete	seller	t	2026-06-29 00:24:12.94596+05:30
3f5f2528-bb12-4c70-a28a-7271f796a3c9	pickup_confirmed	seller	t	2026-06-29 00:24:12.94596+05:30
7beca39d-60a5-4457-a748-2b180f404a1d	order_booked	seller	t	2026-07-16 13:49:54.648273+05:30
3dfef8b6-79d5-4057-bcbb-f9e0b7a3cda2	order_delivered	seller	t	2026-07-16 13:49:54.648273+05:30
d93d58b6-e87c-4459-b16f-df0f60ca7529	order_rto	seller	t	2026-07-16 13:49:54.648273+05:30
434bab7b-a2ff-47bf-9717-aa80c67b07d8	order_ndr	seller	t	2026-07-16 13:49:54.648273+05:30
a1b82a88-724b-4add-b0fd-a7f4b66a1164	wallet_low_balance	seller	t	2026-07-16 13:49:54.648273+05:30
a35b0df3-42bc-41e6-a56e-633cc6b4037a	cod_remittance	seller	t	2026-07-16 13:49:54.648273+05:30
c5c41afb-c421-46dc-a83b-01c4c8958a81	kyc_approved	seller	t	2026-07-16 13:49:54.648273+05:30
ca7de623-62d1-40f5-bed8-c6b2ec6e7e7c	weight_dispute_raised	admin	t	2026-07-16 13:49:54.648273+05:30
8b7bf1f8-8a40-455a-a362-6cae74e2d96f	bulk_upload_complete	seller	t	2026-07-16 13:49:54.648273+05:30
6c06f11a-8102-482a-8851-a61f0d0a98df	pickup_confirmed	seller	t	2026-07-16 13:49:54.648273+05:30
\.


--
-- Data for Name: notifications; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.notifications (id, user_id, title, body, type, is_read, created_at) FROM stdin;
41355557-3ec2-4944-a345-380539435223	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	🚨 Weight discrepancy auto-flagged	Order MP-0603 (DTDC): Courier charged 900g vs your declared 450g (100% difference). Review and raise a dispute.	weight_dispute	f	2026-06-23 10:05:50.732928+05:30
b5fb70f4-8924-4be2-9a57-facef7bb77e4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	⚠ NDR: Order MP-0603 needs action	Delivery attempt failed for Ravi Kumar. Please take action within 3 days to avoid auto-RTO.	ndr	f	2026-06-23 10:05:50.732928+05:30
301f3e00-493f-46bc-bda4-c567254e5d65	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	✅ Weight dispute refund processed	Dispute for order MP-0607 approved. ₹16.00 has been credited to your wallet.	refund	t	2026-06-23 10:05:50.732928+05:30
d9a7c2a4-a71e-45c8-8aab-dba0ae02b018	43d34950-ea35-4598-8c8f-2002fc5953f3	💳 Credit limit near exhaustion	You have used ₹41,200 of your ₹50,000 credit limit (82.4%). Please recharge to avoid order blocks.	credit_alert	f	2026-06-23 10:05:50.732928+05:30
9792dcd1-67d0-4b9c-9e20-01490eae3695	653787d1-1959-4534-966a-fbba82665456	5 weight disputes need attention	5 open disputes including 2 auto-flagged high-difference cases.	admin_alert	f	2026-06-23 10:05:50.732928+05:30
\.


--
-- Data for Name: order_items; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.order_items (id, order_id, sku, name, quantity, unit_price, weight_kg, created_at, tax_rate, hsn_code) FROM stdin;
0bd24600-b6fe-42a4-b6bd-9c73e18d62f2	3b9e92ed-039a-4e56-a322-089a71303df7	hjjjjkkk	Test products kurti	2	100.00	0.000	2026-07-17 00:27:30.940044+05:30	0.00	787878
96eb5936-b21a-404d-aba9-3e8982712a1b	3b9e92ed-039a-4e56-a322-089a71303df7	NHJKKJ	Test products kurti 2	1	100.00	0.000	2026-07-17 00:27:30.940044+05:30	0.00	787878
\.


--
-- Data for Name: orders; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.orders (id, seller_id, mozopost_order_id, seller_order_id, status, payment_mode, consignee_name, consignee_phone, consignee_email, consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode, warehouse_id, dead_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, billed_weight_kg, declared_value, num_pieces, item_description, courier_id, awb_number, auto_allocated, base_freight, cod_charge, margin_applied, total_freight, cod_amount, label_url, fraud_score, fraud_flags, courier_charged_weight_kg, weight_discrepancy_gm, weight_discrepancy_auto_flagged, courier_extra_charge, last_tracking_status, last_tracking_at, rto_initiated_at, channel, created_at, updated_at, shopify_order_id, total_discount, total_tax) FROM stdin;
f229d326-140d-45ba-802a-7e541fb77bee	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000025	\N	booked	prepaid	test logistics	7676767676	\N	test surat area	\N	surat	gujarat	394101	7e2257b7-66d9-4f94-934d-a902436d03bb	0.500	8.00	8.00	6.00	0.077	0.500	500.00	1	Cotton Kurti Set	252f894e-f9e6-47ea-b7b6-27c19a01fb17	MOCK_AWB_1785226042725_702	t	50.00	0.00	10.00	60.00	0.00	\N	52	[{"code": "short_address", "type": "error", "message": "Address too short (16 chars) — delivery failure risk HIGH"}, {"code": "incomplete_address", "type": "warning", "message": "Possibly missing: house number"}, {"code": "not_serviceable", "type": "error", "message": "Pincode not in serviceable database"}]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-16 21:47:30.155224+05:30	2026-07-28 13:37:22.725413+05:30	\N	0.00	0.00
3b9e92ed-039a-4e56-a322-089a71303df7	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000026	\N	unprocessed	prepaid	New test xpressbess 	6567678767	\N	surat, area 45, test area, local	\N	surat	gujarat	394101	\N	0.500	7.00	6.00	2.00	0.017	0.500	300.00	3	Test products kurti, Test products kurti 2	\N	\N	f	0.00	0.00	0.00	0.00	0.00	\N	85	[{"code": "not_serviceable", "type": "error", "message": "Pincode not in serviceable database"}]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-17 00:27:30.940044+05:30	2026-07-28 21:22:52.009558+05:30	\N	0.00	0.00
0c8ab4e4-a5ba-41e4-862d-100655ff7148	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000019	#1002	unprocessed	cod	Russell Winfield	8068001234	Russel.winfield@example.com	105 Victoria St	\N	Toronto	ON	M5C1N7	6e85ae2e-9ba5-4ab2-8a2f-4c3a4dc104a5	0.500	\N	\N	\N	\N	0.500	3329.90	1	\N	\N	\N	f	0.00	0.00	0.00	0.00	3329.90	\N	0	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-15 15:02:57.468523+05:30	2026-07-15 15:02:57.468523+05:30	\N	0.00	0.00
f4d35d28-0b2e-493e-90e1-0e69a8eadeb7	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000020	#1003	unprocessed	prepaid	Russell Winfield	8068001234	Russel.winfield@example.com	105 Victoria St	\N	Toronto	ON	M5C1N7	6e85ae2e-9ba5-4ab2-8a2f-4c3a4dc104a5	0.500	\N	\N	\N	\N	0.500	1289.91	1	\N	\N	\N	f	0.00	0.00	0.00	0.00	0.00	\N	0	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-15 15:02:57.505992+05:30	2026-07-15 15:02:57.505992+05:30	\N	0.00	0.00
57ddb91e-25db-4381-bd3f-580af1bc45c1	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000021	#1004	unprocessed	prepaid	Russell Winfield	8068001234	Russel.winfield@example.com	105 Victoria St	\N	Toronto	ON	M5C1N7	6e85ae2e-9ba5-4ab2-8a2f-4c3a4dc104a5	0.500	\N	\N	\N	\N	0.500	1399.90	1	\N	\N	\N	f	0.00	0.00	0.00	0.00	0.00	\N	0	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-15 15:02:57.508498+05:30	2026-07-15 15:02:57.508498+05:30	\N	0.00	0.00
18734bab-210f-4c2a-b09b-1b8e825701e4	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000022	#1005	unprocessed	prepaid	Karine Ruby	16135550114	karine.ruby@example.com	151 O'Connor St	\N	Ottawa	ON	K2P2L8	6e85ae2e-9ba5-4ab2-8a2f-4c3a4dc104a5	0.500	\N	\N	\N	\N	0.500	759.95	1	\N	\N	\N	f	0.00	0.00	0.00	0.00	0.00	\N	0	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-15 15:02:57.510441+05:30	2026-07-15 15:02:57.510441+05:30	\N	0.00	0.00
f206cce4-ca21-4c38-9017-9c02fdf673e8	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000014	\N	unprocessed	prepaid	Test Customer 2	9876543212	\N	456 Second St	\N	Mumbai	Maharashtra	400001	\N	1.000	\N	\N	\N	\N	\N	100.00	1	\N	\N	\N	t	0.00	0.00	0.00	0.00	0.00	\N	\N	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-14 19:17:34.337312+05:30	2026-07-14 19:17:34.337312+05:30	\N	0.00	0.00
fb440a6b-ced4-46e0-9241-947636cc096a	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000015	\N	unprocessed	cod	Test Customer 3	9876543213	\N	789 Third St	\N	Bangalore	Karnataka	560001	\N	2.000	\N	\N	\N	\N	\N	100.00	1	\N	\N	\N	t	0.00	0.00	0.00	0.00	0.00	\N	\N	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-14 19:17:34.337312+05:30	2026-07-14 19:17:34.337312+05:30	\N	0.00	0.00
a97205c3-b0bf-4faf-8d69-6b9b0057ba67	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000016	\N	unprocessed	prepaid	Test Customer 4	9876543214	\N	101 Fourth St	\N	Chennai	Tamil Nadu	600001	\N	0.500	\N	\N	\N	\N	\N	100.00	1	\N	\N	\N	t	0.00	0.00	0.00	0.00	0.00	\N	\N	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-14 19:17:34.337312+05:30	2026-07-14 19:17:34.337312+05:30	\N	0.00	0.00
d1f1782c-8533-425b-a128-3d20ccab2145	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000017	\N	unprocessed	cod	Test Customer 5	9876543215	\N	202 Fifth St	\N	Kolkata	West Bengal	700001	\N	3.000	\N	\N	\N	\N	\N	100.00	1	\N	\N	\N	t	0.00	0.00	0.00	0.00	0.00	\N	\N	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-14 19:17:34.337312+05:30	2026-07-14 19:17:34.337312+05:30	\N	0.00	0.00
d947cd54-792b-4e8b-b896-7f500a29cc1f	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000013	\N	unprocessed	prepaid	Test Customer	9876543210	\N	123 Test St	\N	New Delhi	Delhi	110001	\N	1.500	\N	\N	\N	\N	\N	100.00	1	\N	\N	\N	t	0.00	0.00	0.00	0.00	0.00	\N	\N	[]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-14 19:13:11.578531+05:30	2026-07-14 19:30:13.511694+05:30	\N	0.00	0.00
c5ab1d49-2be6-4edc-a37a-34d1910adfcc	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000018	\N	unprocessed	prepaid	Abhi	6455596087	\N	ryzon 111	\N	surat	gujarat	394101	\N	0.500	7.00	2.00	2.00	0.006	0.500	500.00	1	\N	252f894e-f9e6-47ea-b7b6-27c19a01fb17	\N	t	78.00	0.00	5.00	83.00	0.00	\N	60	[{"code": "short_address", "type": "error", "message": "Address too short (10 chars) — delivery failure risk HIGH"}, {"code": "not_serviceable", "type": "error", "message": "Pincode not in serviceable database"}]	\N	0	f	0.00	\N	\N	\N	dashboard	2026-07-14 21:20:57.647023+05:30	2026-07-14 21:20:57.647023+05:30	\N	0.00	0.00
d5b21fd3-f5da-488b-9917-cf584de269e0	62d61b1b-eccb-4a61-931e-84fa48fc66c6	MP2607000023	SH12345TEST	delivered	prepaid	Test User	9876543210	\N	123 Street	\N	New City	Gujarat	394230	6e85ae2e-9ba5-4ab2-8a2f-4c3a4dc104a5	0.500	\N	\N	\N	0.000	0.500	0.00	1	\N	252f894e-f9e6-47ea-b7b6-27c19a01fb17	MOCK_AWB_1784190089370	t	50.00	0.00	10.00	60.00	0.00	\N	\N	[]	\N	0	f	0.00	delivered	2026-07-16 13:56:31.679923+05:30	\N	shopify	2026-07-16 13:50:04.659622+05:30	2026-07-16 13:56:31.679923+05:30	SH12345TEST	0.00	0.00
\.


--
-- Data for Name: pickup_requests; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.pickup_requests (id, seller_id, warehouse_id, courier_id, pickup_date, expected_package_count, status, created_at, time_slot, notes) FROM stdin;
880ca352-9cb8-441e-af62-eac09361adbc	62d61b1b-eccb-4a61-931e-84fa48fc66c6	\N	ebbc470f-0e63-472a-91bb-5be52cdac3fa	2026-06-26	1	cancelled	2026-06-26 11:19:30.506611+05:30	\N	\N
cd296c2b-f684-4b16-b4ea-b260ddaccb3c	62d61b1b-eccb-4a61-931e-84fa48fc66c6	\N	ebbc470f-0e63-472a-91bb-5be52cdac3fa	2026-06-26	1	cancelled	2026-06-26 11:20:01.462096+05:30	\N	\N
8ea20a58-4886-4ae0-a357-14d71a87a641	62d61b1b-eccb-4a61-931e-84fa48fc66c6	\N	\N	2026-06-25	1	picked_up	2026-06-25 16:48:07.778902+05:30	\N	\N
ed085f0c-4325-4241-b910-cf55ebe4119e	62d61b1b-eccb-4a61-931e-84fa48fc66c6	\N	ebbc470f-0e63-472a-91bb-5be52cdac3fa	2026-07-06	1	scheduled	2026-07-07 01:06:35.032671+05:30	\N	\N
\.


--
-- Data for Name: pincode_master; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.pincode_master (pincode, city, state, zone, is_active) FROM stdin;
394230	Surat	Gujarat	A	t
400013	Mumbai	Maharashtra	A	t
400001	Mumbai	Maharashtra	A	t
411001	Pune	Maharashtra	A	t
560001	Bengaluru	Karnataka	B	t
110001	Delhi	Delhi	B	t
600001	Chennai	Tamil Nadu	B	t
500001	Hyderabad	Telangana	B	t
700001	Kolkata	West Bengal	C	t
380001	Ahmedabad	Gujarat	A	t
302001	Jaipur	Rajasthan	B	t
226001	Lucknow	Uttar Pradesh	C	t
\.


--
-- Data for Name: rate_cards; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.rate_cards (id, courier_id, zone_from, zone_to, min_weight_kg, max_weight_kg, base_rate, additional_rate_per_kg, cod_charge_fixed, cod_charge_pct, is_active, created_at, seller_id) FROM stdin;
a8649fc1-f01f-4e0f-95cd-4b37d2cae078	252f894e-f9e6-47ea-b7b6-27c19a01fb17	ALL	ALL	0.000	50.000	78.00	18.00	15.00	1.50	t	2026-06-23 10:05:50.727009+05:30	\N
c617971b-8268-4583-9e66-e9960bb82fce	ebbc470f-0e63-472a-91bb-5be52cdac3fa	ALL	ALL	0.000	50.000	60.00	18.00	15.00	1.50	t	2026-06-23 10:05:50.727009+05:30	\N
50f5179b-8476-4324-a0e1-4206dbfeee67	24959a43-1264-461c-ae8a-fa14e5517ea9	ALL	ALL	0.000	50.000	65.00	18.00	15.00	1.50	t	2026-06-23 10:05:50.727009+05:30	\N
\.


--
-- Data for Name: referral_transactions; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.referral_transactions (id, referral_id, order_id, order_freight, commission, status, paid_at, created_at) FROM stdin;
\.


--
-- Data for Name: referrals; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.referrals (id, referrer_id, referred_id, referral_code, status, commission_pct, total_orders, total_commission, paid_commission, created_at, activated_at, updated_at) FROM stdin;
\.


--
-- Data for Name: refresh_tokens; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.refresh_tokens (id, user_id, token_hash, device_info, ip_address, expires_at, revoked_at, created_at) FROM stdin;
2b7b4b2e-a3b1-464e-8545-bae348d76cd7	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$vGqHwlWhWPgrrOrz.0tln.rKQnBwFuE56t0x/lZsRxdwUp66kaZLq	\N	\N	2026-07-23 10:14:06.986+05:30	\N	2026-06-23 10:14:06.986929+05:30
a0e42109-d674-4029-87a6-acd0dab22c1f	653787d1-1959-4534-966a-fbba82665456	$2a$08$2B0nh4ikGcupq8JvFmWuvetKX.xSNNZpPUzJU/BIPCxTjQa8In3/u	\N	\N	2026-07-23 10:23:20.033+05:30	\N	2026-06-23 10:23:20.033643+05:30
4ee968e0-06e3-470e-a63b-51bafaa44d39	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$x4wmHQesz0i/1QRlDLS51.omEmlL2vMSbICuDDnKday1mr9HzPbL2	\N	\N	2026-07-23 10:37:49.939+05:30	\N	2026-06-23 10:37:49.939519+05:30
cc4737eb-24de-43d1-b0fe-43a69ba7f052	653787d1-1959-4534-966a-fbba82665456	$2a$08$20ImunN8YR/ZFXS4V986yeKHdUYYs5BWDVrNijfGCC.1zWdgc5b6.	\N	\N	2026-07-23 10:38:00.207+05:30	\N	2026-06-23 10:38:00.208083+05:30
c367adae-34ad-4d5b-b4ea-a63551064a7b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$yVBRj/Ir68qwdNjND8qLZu2dmjlwafj58RTJ/gcmJ/uegag71OXXu	\N	\N	2026-07-23 10:58:18.483+05:30	2026-06-23 11:13:25.286493+05:30	2026-06-23 10:58:18.484018+05:30
1df3dff4-73c8-417a-b0a0-1abf80f4ac59	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$ORDae86lDiVy/hCxkxUx2e0A0obKYbkqkmkEIXmcWYE.qKltojgue	\N	\N	2026-07-23 14:04:32.625+05:30	\N	2026-06-23 14:04:32.626046+05:30
a341b56d-52e9-42ce-81cb-6fcda95d7d8f	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$EYQEVvDoFVzJmc2PmqK5uejM8rvJPuOpAiBKL2Bc./k2DyBvfSt4a	\N	\N	2026-07-23 14:16:43.275+05:30	\N	2026-06-23 14:16:43.276025+05:30
1a1f3fec-027e-45f9-a03a-6816ede5d225	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$J7Z47FvO7ZHP.fOSP8gsy.RqwXby.iPIg7snbgTXsD3qnb4G6Dzzm	\N	\N	2026-07-24 18:37:38.402+05:30	\N	2026-06-24 18:37:38.402941+05:30
9218f707-faf9-4551-ae53-29fa8606338d	653787d1-1959-4534-966a-fbba82665456	$2a$08$vcoXWU.j1QnGYQZ6n0FZl.ituhOnW9.nJNNDdEZRueZ6ve368TtKq	\N	\N	2026-07-24 18:42:01.899+05:30	2026-06-24 19:51:31.327167+05:30	2026-06-24 18:42:01.900099+05:30
828453fc-aab1-4ead-b79a-d90c47651c64	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$qKkzRFdUZmw9WbiM7fgJve3TnQ57VagxOpiDOrr4wsuQsVVtrk/Xa	\N	\N	2026-07-24 21:12:08.143+05:30	2026-06-24 21:29:25.333055+05:30	2026-06-24 21:12:08.144197+05:30
0e28f3e8-d58f-4278-9e4a-1e076dfea5ee	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$HQxOZZIgov4PQUUFyzYSEeqI32UC/zainiW2jtw2XYVSPksGasz7a	\N	\N	2026-07-26 10:59:01.008+05:30	2026-06-26 13:20:06.916364+05:30	2026-06-26 12:53:13.818009+05:30
ee444049-8dae-461d-b1b6-2423bb3d1a76	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$2JUgvfZuKn0T/Yfr3sz0O.yQgr9aAgnS2oST15ZuXrzfvByJdrDsi	\N	\N	2026-07-24 21:50:20.518+05:30	2026-06-24 22:52:18.616115+05:30	2026-06-24 21:50:20.518508+05:30
121aba18-f6bf-4033-a702-704e07314742	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$8gUkiCAGbhQNtvOoQCUunuwdnLER.WifQkWzWVx7K1g92Xcml9nWy	\N	\N	2026-07-25 09:56:00.883+05:30	2026-06-25 10:11:18.123452+05:30	2026-06-25 09:56:00.883432+05:30
3954871f-95ff-468a-8c47-5786c870ac25	653787d1-1959-4534-966a-fbba82665456	$2a$08$.s.HHmnd7G2ZxQkxGyurwehdIZoUR12LSYrr2Uuyy7G7gNU70KsAG	\N	\N	2026-07-25 10:16:47.764+05:30	\N	2026-06-25 10:16:47.765838+05:30
e29bbce7-788e-444e-aded-401a88a91729	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$4gK6ltUM4cT4mY//lAeXLuJGesl5YmzD7ytvgw0nRpXAvuLAKJ8/i	\N	\N	2026-07-25 10:19:30.619+05:30	2026-06-25 11:11:57.717487+05:30	2026-06-25 10:19:30.619859+05:30
308e0439-f880-4216-bd5f-b9be9541494d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$N9DdvELgWG6xPZ6r/dG/wuisqvPf7BY242uYgxRM.nkBmotk7K9MW	\N	\N	2026-07-25 16:12:43.838+05:30	2026-06-25 16:44:23.170211+05:30	2026-06-25 16:12:43.839096+05:30
0cbfb42f-b3a2-436c-970d-38876650586d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Tyzz25EhTjpyMepb8fP5A.pg6mpDuu5Lmxa4Xlt75EKmCPt0fKH.O	\N	\N	2026-07-25 16:14:16.271+05:30	2026-06-25 16:44:23.194199+05:30	2026-06-25 16:14:16.272022+05:30
21807624-5e04-4684-8113-1493786a640d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$BAySN84o66CshEiL/Ijhg.mVK1SKF/ZYmhVHxGYTeLWLYqynt9JDO	\N	\N	2026-07-25 16:59:32.335+05:30	2026-06-25 17:15:17.33404+05:30	2026-06-25 16:59:32.335764+05:30
68797ace-1d21-448c-a8b4-41fb7bdaee76	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$q8hkrBQIOQMeDkp4F2NLGeeDD27eZ7.tNyKeH90/kjZ4kd1iwju3S	\N	\N	2026-07-25 17:19:11.827+05:30	2026-06-25 17:38:36.995195+05:30	2026-06-25 17:19:11.828254+05:30
0e9f9d6f-5f3e-4101-af11-f08e5712258d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$X4m6iTFj5g4IxzJr.iifjuqLTpvuFZS/S/tG4UPLnkAYcjAjsnAHW	\N	\N	2026-07-25 18:01:26.263+05:30	\N	2026-06-25 18:01:26.263745+05:30
8d444cc9-18af-4ab4-9f38-7e876f44102d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$uvFO7zCwLfG7r2s.lEowNe2aUCs8aKYM/XESQtTW5jgfoBXjNxUOy	\N	\N	2026-07-25 18:12:24.527+05:30	\N	2026-06-25 18:12:24.528005+05:30
4d2ee99c-7c09-44e1-a2f5-a1684540bd6b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$2QTxSjQqvu/w3P/nHtl9QOEk80RTFk4Q5yRukDBEuNDLNGnh3BWfS	\N	\N	2026-07-25 20:13:49.453+05:30	\N	2026-06-25 20:13:49.453751+05:30
c5f7456a-2339-451f-9de4-9d06c653a9c5	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$DXD.9oJ6kwXbJqDNMtLDUONiwBZ4FvM3xoXZe9tbwW/VTUGD/pZ36	\N	\N	2026-07-25 20:13:56.656+05:30	2026-06-25 21:01:03.95769+05:30	2026-06-25 20:13:56.656524+05:30
f8a2a923-20dc-4b47-ab48-6db96a429884	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$YYrzJvQf1Z2KyqsxyshPYOF2ZxBaoBp9pcqBQ44ppKXSIySWidUaG	\N	\N	2026-07-25 21:04:04.031+05:30	\N	2026-06-25 21:04:04.031896+05:30
729bf5f2-d1a5-46a1-a4b9-4665805c6786	653787d1-1959-4534-966a-fbba82665456	$2a$08$89YZi6hPv3YA4csWheN66ezQ/9bETk0/nZyyQtSk/gPXuWzh6ePA6	\N	\N	2026-07-25 22:50:14.579+05:30	2026-06-25 23:08:30.773041+05:30	2026-06-25 22:50:14.579464+05:30
2b89c930-08fb-45ac-921d-b19fd1680c98	653787d1-1959-4534-966a-fbba82665456	$2a$08$zbnmE8ExeinwKAx8U3AUnuPswwqB5U9pDX6vDrvNm20rUlFkQm.Si	\N	\N	2026-07-25 23:27:00.656+05:30	\N	2026-06-25 23:27:00.656734+05:30
4927882e-039a-4b78-983e-b7604eba6752	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$h9D52ODML/doYgt8jA5S6O9HVd1qnaVHdrcpazfi0UPBjE9C63LVW	\N	\N	2026-07-25 23:27:58.633+05:30	2026-06-25 23:44:37.873247+05:30	2026-06-25 23:27:58.634265+05:30
926aee31-77e8-46dc-9388-25170253f0b5	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$nfRTaKejGIaVr65jYk7ZdeLGPn/o1Bm2e30U9pH6.AU8aVMX4ILWy	\N	\N	2026-07-25 23:59:48.247+05:30	\N	2026-06-25 23:59:48.247468+05:30
5ee5cd97-1e77-4d3c-bf3d-f219d36be269	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$fB53eQx1Q7v8firB8sXjsuAzNsLoGxwyqBo88TmqRXiSvyvbyk19e	\N	\N	2026-07-25 23:59:50.49+05:30	2026-06-26 09:24:43.333561+05:30	2026-06-25 23:59:50.491305+05:30
d39e8aa1-7904-4d85-ac8a-5108684665bd	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Byhc1qfyuLZwRrff0X6l3.63vxVknSvsbZ.GIsN5gugy.MvfcpL1i	\N	\N	2026-07-26 09:56:14.124+05:30	2026-06-26 10:11:15.307579+05:30	2026-06-26 09:56:14.129464+05:30
05ddebec-de3e-4990-8b81-887ed36cc7a6	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$MGihPxZ7fOL9aWlVdKtyeuIesPN43CuNb1CZeey6Ae14l0weXxw0q	\N	\N	2026-07-26 10:59:01.008+05:30	2026-06-26 11:19:08.70014+05:30	2026-06-26 10:59:01.008586+05:30
df0ea0ba-6704-446c-ad7d-478410e61ff1	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$AmyM.h79JkraPzPauvHmSugxteaavrCTwGhSw6bH4cx7TtsvpSlbS	\N	\N	2026-07-26 10:59:01.008+05:30	2026-06-26 11:40:21.277787+05:30	2026-06-26 11:19:08.890327+05:30
df0b1ac6-d941-44d0-b6f3-3b9d454051f1	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$bRIa6ESsChWgINUBvByu2exUKSmrFEXOOzBCWf/O5SH1Ru.xY/wmK	\N	\N	2026-07-26 10:59:01.008+05:30	2026-06-26 12:53:13.783577+05:30	2026-06-26 11:40:21.404394+05:30
ae3e2e05-1e86-49bd-b250-751ecf6671bd	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$2i4EB6W7oXY8vBB7u8MZSeXOy5x6mK9lcs6GNmA/KQb/ZHC6okDGW	\N	\N	2026-07-26 10:59:01.008+05:30	2026-06-26 14:33:54.950066+05:30	2026-06-26 13:20:06.951689+05:30
f122b825-d17a-4f44-ac56-0406d132f57b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$EbQuvxW2ekpVhOIxL3/hreOnczEcgivp38eFcpyMcI1SHrx9QMhvG	\N	\N	2026-07-26 10:59:01.008+05:30	\N	2026-06-26 14:33:55.028483+05:30
a0c922c4-ff0d-4d0b-ada5-e0940546add5	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$DmRvUXAJeF8sUykcIJ/CVeqaAx4LrRIiYK6RYwGZHuHQlbFmyne0a	\N	\N	2026-07-26 14:34:04.43+05:30	\N	2026-06-26 14:34:04.430929+05:30
aade1e4d-68a9-4e91-acae-e88ee77d7270	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$KLs02MEk7oSNaTdHP/fxN.Ax3KtOgj6foGQ/.tInl1FezUVWXbaCq	\N	\N	2026-07-26 14:54:23.239+05:30	2026-06-26 15:56:08.381988+05:30	2026-06-26 14:54:23.240106+05:30
6e13dc36-44db-41fc-8017-b65412452c0d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$pBcQz1UcqO9PKXiX4yokL.f9mbL7uNGUWUUPyQBAYeo73jJo025Zy	\N	\N	2026-07-26 14:54:23.239+05:30	\N	2026-06-26 15:56:08.446498+05:30
197d1e62-0551-4d90-a11f-e5dcde667e5d	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$owbeVK2g6wLeARDI1Jjwv.3Iid6HNO4/jGSgmsEwf9o/GzU7tZb4u	\N	\N	2026-07-26 17:00:01.699+05:30	\N	2026-06-26 17:00:01.699889+05:30
8a347683-91c0-4a99-884b-eb082504b647	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$3bddkhjsntmxDWnBY05fo.WjLjoM9IjWE1yqDIkM7LW8Tcpxuxejy	\N	\N	2026-07-26 17:03:28.416+05:30	\N	2026-06-26 17:03:28.416454+05:30
3e1ec243-8fa4-42cd-88be-d91e3b1c1e8c	653787d1-1959-4534-966a-fbba82665456	$2a$08$sCQfRSHUJNzLGcYVRlVQPusMNbmd1QIoZiiX4QdBjukK/3P0oFSv.	\N	\N	2026-07-26 17:34:25.299+05:30	2026-06-26 17:49:56.546543+05:30	2026-06-26 17:34:25.299599+05:30
df30e98e-be49-4068-97b5-657a10b3a74a	653787d1-1959-4534-966a-fbba82665456	$2a$08$6FcVtm7fh.w9noJI2zoLRO2dC6baBdamKYp8wgJznLrHVqGGGYw5W	\N	\N	2026-07-26 17:34:25.299+05:30	\N	2026-06-26 17:49:56.572521+05:30
97467267-345c-48af-84fd-78d6ac9cf267	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$gkYvxCbRjsV.iSuj2Zdt1uEFlRJ6P6bCxvJEAVBmvIDRRUj45lWMm	\N	\N	2026-07-27 01:40:49.858+05:30	\N	2026-06-27 01:40:49.859029+05:30
6ee8b131-ac15-4a07-8f9d-69605df2b81c	653787d1-1959-4534-966a-fbba82665456	$2a$08$4EwvF8jDla/8StVEt0cNv.5oBPBorU/PaEgnRgozoKRk4STHZ03jW	\N	\N	2026-07-27 01:40:59.351+05:30	2026-06-27 01:57:19.635726+05:30	2026-06-27 01:40:59.352378+05:30
8e383887-3390-48b4-98cd-74f48f43c93f	653787d1-1959-4534-966a-fbba82665456	$2a$08$69LBp.Ttw1UQw/X5u1sGDuks2uiSXd/.8JjpHdYCx7N9ICWOoKc3y	\N	\N	2026-07-27 01:40:59.351+05:30	2026-06-27 02:14:49.940225+05:30	2026-06-27 01:57:19.667582+05:30
2bbf61e2-8106-4e43-bd2e-e3660c84fe41	653787d1-1959-4534-966a-fbba82665456	$2a$08$v818eS.Q1blDaamPeLUNRuogCzGtlWpKfbXhoo0aWhQxrkzLOHdvK	\N	\N	2026-07-27 01:40:59.351+05:30	2026-06-27 21:24:03.94657+05:30	2026-06-27 02:14:49.961666+05:30
8eb5c438-de58-4f98-8d95-add5996669d5	653787d1-1959-4534-966a-fbba82665456	$2a$08$48tDuVhAvg.Ex1eiOtdJ/.nW7u.fJlXDLyMwAwjx/7kiLqpvjN7P6	\N	\N	2026-07-27 01:40:59.351+05:30	\N	2026-06-27 21:24:03.989834+05:30
d6c3b265-ca55-4e53-8547-c5a8a96e07d5	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$aPpCWJgSqtj4bdhYPDmsRezSHKwEqj8bpHrjpl9yXtcfxxTM2nAku	\N	\N	2026-07-28 00:34:51.229+05:30	2026-06-28 01:02:36.178399+05:30	2026-06-28 00:34:51.230072+05:30
0f63deff-a1f4-4b42-8fe6-f04ebd83343d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$m.6NN8LfAw1kYNB/MgwSoe26kZiCT4vsPHLprGEvDsxBbwBHMI57G	\N	\N	2026-07-28 00:34:51.229+05:30	2026-06-28 11:41:47.497518+05:30	2026-06-28 01:02:36.208202+05:30
918400bc-9ca4-4dc7-bfd3-7bc0f5730449	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$0n/slxVobYrkDCukQGzfFeMfbdV9Jwi16u0mC.p70IRyC046kpU0i	\N	\N	2026-07-28 00:34:51.229+05:30	2026-06-28 12:09:07.428353+05:30	2026-06-28 11:41:47.540817+05:30
586d6321-47e4-443b-8408-0a61294c2f37	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$//RbWnCu1jqdy7K/q3CuSOMcE.vlAvrFyS6k/ktluCBI9FBKXCa8S	\N	\N	2026-07-28 00:34:51.229+05:30	2026-06-28 15:11:40.13944+05:30	2026-06-28 12:09:07.469449+05:30
09d63016-6543-4713-a327-959a7fd6412f	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$UYwwj1iBIhStrdKVTrW4UeRtsimwDfkOaSmb.UuaL7gTHVWCqfizu	\N	\N	2026-07-28 00:34:51.229+05:30	\N	2026-06-28 15:11:40.167946+05:30
8b43c412-148a-49df-8a3f-1d30e6c81cd8	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$.1THDF4YyatVscaBO6PUl.M7gKr3kNcdmOdyb1lDA8Lx/IaYtWhxW	\N	\N	2026-07-28 15:21:55.82+05:30	2026-06-28 15:37:56.080316+05:30	2026-06-28 15:21:55.820594+05:30
64b2579f-5b7b-4ad4-bb3c-de83319515ea	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$r0hqkQ9fzteuOnzcDukMFO7szooKvPztthcrvHfTab7g.GcEYUG/W	\N	\N	2026-07-28 15:21:55.82+05:30	2026-06-28 15:59:23.022498+05:30	2026-06-28 15:37:56.106673+05:30
e1b6f4f5-895c-4d5c-9dbc-4b673ee40de4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$kVl84jvUxR3lQHS.zrVv7.owcl4tyrScapVaRiXRgQO5bcsYIaxf2	\N	\N	2026-07-28 15:21:55.82+05:30	2026-06-28 16:15:08.107593+05:30	2026-06-28 15:59:23.046588+05:30
b616f52e-4775-4b9b-a632-6e7fb29664d2	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$/b9wqJBq5OzYaCyrZCpN3.PWqp3v88RnTnbYzL8G4xSmwSAj9Fa/K	\N	\N	2026-07-28 15:21:55.82+05:30	2026-06-28 16:30:29.131613+05:30	2026-06-28 16:15:08.172108+05:30
231e64a8-9be0-417a-b9cf-98a645e2cbb7	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$ADchuAO1E6Eh/8MCV.ONK.tjgLRHgJYbc3YyWDLnKpsFZCOlNZJBu	\N	\N	2026-07-28 15:21:55.82+05:30	\N	2026-06-28 16:30:29.195746+05:30
560e4a54-9dbe-4305-9e0b-a8d65f5fb060	653787d1-1959-4534-966a-fbba82665456	$2a$08$liCi1z/KQCfLlLRyGvTt9OGzN6bYya9L6jux1FmSNltWhPIztlJ0m	\N	\N	2026-07-28 16:34:32.616+05:30	\N	2026-06-28 16:34:32.616849+05:30
91f6b4e5-b12d-4c58-aab8-7c57442dece0	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$26nr5I1YtXTaWxP6SBdstueqUkMXuvVR0eZVWMv9dDeXaOBG0z5EC	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-28 17:04:54.979152+05:30	2026-06-28 16:48:27.583224+05:30
1e9d4818-12d7-4cd2-be11-65d434895dfb	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$2HHr3ToIXtkYHB2yZs/cNeugrumx0GtHnDE0krcT3VkK.KsGfawwy	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-28 17:21:07.796857+05:30	2026-06-28 17:04:55.009267+05:30
f0ed578a-d782-44f5-9550-07f88ced096a	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Xpf6LrgKnv8a3TGAhdV1.uWxIrMn9J1EDmbmdpR29WVK4F3ZMDcCK	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-28 21:17:33.509995+05:30	2026-06-28 17:21:07.819053+05:30
3b1302a9-db4a-4fa7-b7f5-b0a4479822fa	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$fciHoMpHLUVh4Kjn/J1c6.avuZ7KeAiFJMv7Sjo6ec6XYNQGB0TKS	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-28 22:19:34.251279+05:30	2026-06-28 21:17:33.615714+05:30
3a3572f9-1aea-4cd2-8d9c-940ca02c8943	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$M2D2fIS/TLdfHjUdQd9aYuApSVJC08FPQLb9uLFqZjmlDYWkjCUPq	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-28 23:08:35.715182+05:30	2026-06-28 22:19:34.30611+05:30
c28232de-8c51-4f58-97ff-ae253c306c8b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$lNiXFghKwK.X/ia/pYibouI9JrQOtN1Fd15i1G0cRZN05PkD2EufC	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-28 23:30:56.39066+05:30	2026-06-28 23:08:35.741546+05:30
dee959f7-1f52-4f42-a3ce-f3722c409875	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$g1wNKd0.WivONVNk93d2iupPM4k1AA.S.D95qcHAFjYyRzR6DSgpC	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 00:23:51.962766+05:30	2026-06-28 23:30:56.413565+05:30
86ff3648-255f-44c7-b041-84a419c1566e	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$kNGHWF5TT.yRZdI6HOM.5OCfMyuyfQQWbRiGkZhKI4gtjYZXsmrWe	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 00:39:32.329117+05:30	2026-06-29 00:23:51.987455+05:30
3fada6aa-7aac-4316-b89e-3cbbdafc42af	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$yVuLQSSxDkXDheWV2F7s2.sYzgLkjOHE2vM4Q.RP6Iq4rBsXhMmhe	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 00:54:56.280211+05:30	2026-06-29 00:39:32.359673+05:30
263692af-4af5-44d9-9fd1-c5e1dd69ab57	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$sT2xsanuEqD.x75iiRC6N./P/.HmdyerxbZA.A3EZAFwNhNdAjYHW	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 01:09:59.284714+05:30	2026-06-29 00:54:56.302197+05:30
152586b5-f43d-4fb9-9544-2ae95fbb2ffd	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$KrSgPAIwamyU0GqKvcpnze2dRryJAdHVmhjF/YNFxUZ/s8aVP3GIu	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 01:25:55.429725+05:30	2026-06-29 01:09:59.340798+05:30
09baf075-79af-408d-a7ff-019f40008c38	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$jnxngq3HXyMUo9S8rThLG.AIx92X0kXK9pkyvo7AX3.24ZHVApPbu	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 01:41:21.988581+05:30	2026-06-29 01:25:55.726567+05:30
d368b624-aca3-4859-8c66-099c06fd61d2	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$RTi2a78XSWinT4TOABcpv.fkZ4afor1D5i7b2K1R7lVojKK8UDQw6	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 02:01:04.530951+05:30	2026-06-29 01:41:22.033533+05:30
b8498c71-e033-43bf-9200-1212a6f7e332	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$ewqSKcg6scwX6KLlcI9opuzZLdLOjbzJcRtPVBQiqlFRpjbqCe00i	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 02:17:54.429427+05:30	2026-06-29 02:01:04.559419+05:30
64d02098-d6db-4dd2-9683-98b075fb2711	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$sBPAQEXc9z0DEWDoqpSntuoLLzr7Qmc/Fb8eQ915E2Ad64Tb42zAW	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 03:26:29.728242+05:30	2026-06-29 02:17:54.479357+05:30
aed02cfd-fcfe-409c-99b3-133509f25104	a74ceda3-bbbb-4fbd-b61c-0475ca7acc41	$2a$08$oqxFdX5dUir7KV6OCdpT7.DvPl4eP/VfZaQ0i7mUG2KAy8RrfuK4y	\N	\N	2026-07-29 04:13:03.162+05:30	\N	2026-06-29 04:13:03.164556+05:30
28e9b45d-daf1-4950-ac43-a9d9e50c4b74	a74ceda3-bbbb-4fbd-b61c-0475ca7acc41	$2a$08$mGQBdjOtee2tIJv23bCtd.FMlogmXy/iQ.hwyNn5WNJppYa14FUSK	\N	\N	2026-07-29 04:13:45.598+05:30	\N	2026-06-29 04:13:45.598486+05:30
9e2671a4-3783-4348-98a5-cd15e2cfe498	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$bBqAVI4u5PEOSkOzHB6WqOJgzbJqs5VEXe1ijW.Fh4QX2CoXrZaKy	\N	\N	2026-07-29 04:16:50.818+05:30	\N	2026-06-29 04:16:50.818517+05:30
8d0e140e-f597-44f9-86ff-99d8a350f737	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$gGHWEg6oirHOjTq6NPuvCueYI/62Fx2XN4PJ8SJmvS0uBhC3Qooiq	\N	\N	2026-07-29 04:31:54.404+05:30	\N	2026-06-29 04:31:54.405924+05:30
1fc1b30e-4628-4bba-b284-80e3b2586e9c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$lxTnHJYGw/OIIRPSqZLb4OkbZHaMI.RV8zyZAFMrFRVytw9dmacey	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 16:32:29.989583+05:30	2026-06-29 03:26:29.784039+05:30
ccc7fdd0-e84d-4e1c-b020-2cae032feb8f	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$XewbvJWBL7Rgvkc0wBmngOE01tjaN./3IEJZFGVRnddU2JP7DadJm	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 17:04:12.011925+05:30	2026-06-29 16:32:30.02044+05:30
636f5c5c-78a0-46c4-9b48-1ac453b5f0e4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Wmnw9iTDTNajfwxglHeznO/zt5UPoyslzwM3QUKDm.98AsfCOFyL2	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 17:21:11.553461+05:30	2026-06-29 17:04:12.036933+05:30
acbbf60a-e6e5-41e2-8c2e-b62c27cff984	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$oVTo9WQa3SSSiUcRWSRJ8eRyUxP0ZHNP..2IsKB0P73hqXqdakwY.	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 17:37:42.470806+05:30	2026-06-29 17:21:11.579959+05:30
4c828e93-7d7c-4430-95b2-eb6aa2d02086	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$zxhqCxOwhHLhM4SlfQSXsezpWG7zMCFKbgOTJ0sNYYEdbXFZ16eUq	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 17:53:25.926192+05:30	2026-06-29 17:37:42.499461+05:30
9771b86a-71b5-4ce9-b1bb-37b09e2405af	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$gKEXIzA2ELwUVgyevDFju.ObJ4bgr4sKWQ4tWKSsZECLK8PJBafNS	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 18:26:45.164075+05:30	2026-06-29 17:53:25.976161+05:30
701eaaa1-286e-4535-9e9c-4e6b331dc39c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$NFpS0V0Cawf6h2atYCgaZ.fhywnKwhAKZcIzmNZU9kx.MWJruF/oK	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 18:42:06.927652+05:30	2026-06-29 18:26:45.193072+05:30
b19fb693-6166-4a9b-b95d-edca3f15dda3	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$QQI.7bkopsMYZ/Y02Mrg1uSe7aUcKigrrc4Q0Y1Q.5YJjIMZDfRji	\N	\N	2026-07-28 16:48:27.582+05:30	2026-06-29 19:19:43.649257+05:30	2026-06-29 18:42:06.953241+05:30
01daeea2-0da3-4cb3-a4aa-b473bcca4e79	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$NPBpKG8GYzJbG7h89MQHXu7z4a8/yfCfsHYxwu2MQTJNBPdwi4zrG	\N	\N	2026-07-28 16:48:27.582+05:30	\N	2026-06-29 19:19:43.68121+05:30
fc4da4fe-755e-45e2-b19d-20bf12f4fd96	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$hkV8wXsM8t8EbZe1bgvCjO7cIC1mt51Dwy0QqTnVNLk52Jb86NS/e	\N	\N	2026-07-29 19:26:03.598+05:30	\N	2026-06-29 19:26:03.599126+05:30
1122dc67-8d81-4184-bc73-cc57a95d150e	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$w856UIZlCa9z9H9OJYDQNeJnrEKY1k4vF5Ow8SHODsZrLD2kDfq0q	\N	\N	2026-07-29 19:26:29.252+05:30	\N	2026-06-29 19:26:29.25221+05:30
02c1488f-66cd-444f-a35f-f47b881c4666	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$fGx1ZtrKdRB028KL5cTBde6iEzE4i7nsypdzOIx7NYuYFLsCwPpRS	\N	\N	2026-07-29 19:29:53.024+05:30	2026-06-29 23:00:54.266133+05:30	2026-06-29 19:29:53.025453+05:30
edc28eea-eaf9-430a-9d86-2e1d5b105948	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$C87yc.9gJQg/kOlOptbmM.LhdB2EGT.VXrxjYjcKdBHSoogkeW0ky	\N	\N	2026-07-29 19:29:53.024+05:30	2026-06-30 10:33:49.132738+05:30	2026-06-29 23:00:54.614464+05:30
c9a533c6-fa63-4544-a1b4-4549dc180c6d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$L03d.d7K0CUuGbrWr6p5I.H.kloUUC4us1Jv1ZMDJTURnFzrDam4a	\N	\N	2026-07-29 19:29:53.024+05:30	2026-06-30 15:29:40.925564+05:30	2026-06-30 10:33:49.157956+05:30
4eccaa80-1b3c-4c75-b033-9141a69a1496	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$ufsxUbXEnU4ZiHEZeF7Pj.Mf.7TVmsnpgSiyyV2y3XYoUfOBjhfFO	\N	\N	2026-07-29 19:29:53.024+05:30	\N	2026-06-30 15:29:40.950988+05:30
5544abd4-4d6a-47f8-8383-ba941e5afc05	653787d1-1959-4534-966a-fbba82665456	$2a$08$sKL3gcpRbGj1efofwMMrA.wKfjZ6eKwcsQUi14EFs/Ylokp.E8xZW	\N	\N	2026-07-30 15:54:46.665+05:30	\N	2026-06-30 15:54:46.666365+05:30
7366ee2e-46f0-457b-b94a-c6df2e210663	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$dLscFh8T33YZ5sm2nOTKzOrRn560RjOhpeOuRiauJysubcBvOimFa	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 16:11:07.045823+05:30	2026-06-30 15:55:31.51531+05:30
8af34d2f-925b-4469-9e57-8785d91443c4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Cr2ixI8dT/RWjgODkdd2Xe2uG2.rO/dZ42BNr/F4gDK/yKfPW92cG	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 16:49:20.709673+05:30	2026-06-30 16:11:07.079045+05:30
ee3da25a-ab07-4f0d-a47a-8c864c82d28d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$GLIAVovjsVFx6eW0zAW6OuQ3j.WH56FKZoQMbY2VgjsZPQuSqdZ32	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 17:05:48.548455+05:30	2026-06-30 16:49:20.78146+05:30
4b7a5b67-aa10-4b70-975a-e9d770194c1f	653787d1-1959-4534-966a-fbba82665456	$2a$08$GiI8FivrUL7WbJvHXQ68au8DnoPH3r30eR77FDWSNI8ENzh4oRi6.	\N	\N	2026-07-30 16:24:45.369+05:30	2026-06-30 17:10:22.768079+05:30	2026-06-30 16:24:45.369851+05:30
0753273e-9f1c-4320-9b25-4fef70699a74	653787d1-1959-4534-966a-fbba82665456	$2a$08$9jIwiRm/7piefdvTr5mGr.b5VbsDi6rgWjYYFckOrMEw69qHgSVWC	\N	\N	2026-07-30 16:24:45.369+05:30	2026-06-30 17:25:31.821016+05:30	2026-06-30 17:10:22.790388+05:30
d24c8593-40eb-4bc3-a327-856ba0cd0ed2	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$U1.4bsELJDGd7Krznsu.UuDjunkVBDNZFfdEwOzMNXyJ/q6wcWoJu	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 17:25:32.003811+05:30	2026-06-30 17:05:48.590307+05:30
e3a2e021-7a11-49d2-a64c-ba8c6f58d488	653787d1-1959-4534-966a-fbba82665456	$2a$08$BysrWahsQJgGu8F861WO9OBl1owkeZdNtNs17uGnQDNg7gQFTJ4qa	\N	\N	2026-07-30 16:24:45.369+05:30	2026-06-30 17:47:00.776267+05:30	2026-06-30 17:25:31.900595+05:30
42cd51ed-a984-4681-afec-f8e1d9ae6879	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Swkt/3ZNXNOiruP.QL8IB.qWPAjcVug/Ehn/zcNo7fRZTB7F.2qVG	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 17:47:13.039672+05:30	2026-06-30 17:25:32.02595+05:30
b474efdb-b255-407f-8bcf-d8a8b7062b5c	653787d1-1959-4534-966a-fbba82665456	$2a$08$C/twqBoT4hQsVEb6Hlpt8.Kqq9sukF.eXGI48WoaSgcIq88qH52ju	\N	\N	2026-07-30 16:24:45.369+05:30	2026-06-30 18:02:00.751089+05:30	2026-06-30 17:47:00.800509+05:30
19e60029-d0bf-4a75-856a-3378bc125861	653787d1-1959-4534-966a-fbba82665456	$2a$08$rtiJdre3Z/NcsEhdwKnNJOh61XSXmxGAHSM.TY7MRi643Y36tvOFS	\N	\N	2026-07-30 16:24:45.369+05:30	\N	2026-06-30 18:02:00.772894+05:30
0f2e40e9-4d20-4c41-b162-cba8b5bb3ae8	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$v4SjbFmA5C2ASXYcNbujn.wVoPmzSFgv6SNBk9D2DDGk9pzRs009K	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 18:12:17.025576+05:30	2026-06-30 17:47:13.065271+05:30
331eddad-5e31-4581-a039-78e7984b261c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$d9TkpwLK7NnnrM/n5Ml0IObAbyQm8rLu1mFaW7BwlqWbJTNlY2Obe	\N	\N	2026-07-30 15:55:31.515+05:30	2026-06-30 18:37:28.179184+05:30	2026-06-30 18:12:17.051219+05:30
c4fd1d2d-c1b6-4031-aabb-050fd941435b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$jvLtxZfZsHLQK8DNJ60KledwlUFASZeyw5XzKhZqZ7mBGdONnCXnu	\N	\N	2026-07-30 15:55:31.515+05:30	\N	2026-06-30 18:37:28.203492+05:30
bb7dc37b-5fd1-4a9d-9db1-bf387a9ee0b2	653787d1-1959-4534-966a-fbba82665456	$2a$08$/R5zkrR7cxObH23O.rmkBudhq8B.r0ebsM6k0Xwa1ZrVH4ZFwywkq	\N	\N	2026-07-30 22:47:58.968+05:30	2026-06-30 23:06:14.560902+05:30	2026-06-30 22:47:58.968932+05:30
a6d916e6-9d55-4a37-8542-cb47d951b4f2	653787d1-1959-4534-966a-fbba82665456	$2a$08$nAk4HtbUhUlQCHBnHVHU1OsZIbsDgbyLDsggPlgTDoseeSi1vrPJy	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 00:08:09.271884+05:30	2026-06-30 23:06:14.58649+05:30
17c8591a-044f-443c-8ea0-11a7494d4825	653787d1-1959-4534-966a-fbba82665456	$2a$08$rijadDI7by9SLN9xlJq/UOngmQ939ZQVQkHAurbxwTLYb5EaRDoM.	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 00:23:47.376283+05:30	2026-07-01 00:08:09.365818+05:30
d42bd988-d13d-44f9-bd8d-11666ae451d8	653787d1-1959-4534-966a-fbba82665456	$2a$08$/lbnGSN9Cd4GwBEkquuGf.G/UEcc2fU3Ml.oW6dG9lhI/dEIyRKW.	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 00:39:09.466675+05:30	2026-07-01 00:23:47.401352+05:30
bd687efd-0a8a-4e24-8bae-bea3cadda1ae	653787d1-1959-4534-966a-fbba82665456	$2a$08$zmg3OJQ1puZznqlGCr9AAutIVDbLv.4LLoYSTvia.lTgT1qUsd66e	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 00:54:11.103092+05:30	2026-07-01 00:39:09.550766+05:30
178b0d76-832d-41f3-af5e-ceb4ac1c5380	653787d1-1959-4534-966a-fbba82665456	$2a$08$3eyWzrCi04ln9HhvwXoCXeKottat.S5RVm5Tog7UPAFUHGsuYby5e	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 01:25:01.164986+05:30	2026-07-01 00:54:11.126598+05:30
c146e5af-198e-493f-9ac9-6455c72d4ff8	653787d1-1959-4534-966a-fbba82665456	$2a$08$IU.fUaTDsX/A1XV6r.l5j.2pB8LZDFrVzfBXP2iRwHsP/XQmhMW7W	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 01:42:03.527029+05:30	2026-07-01 01:25:01.202998+05:30
cd27ffe0-eaf2-4f7c-b0c7-71d1fd07feff	653787d1-1959-4534-966a-fbba82665456	$2a$08$V8/p7z6WYKPykk2wDP5aWuwGljt2Zb0uYXQ0vja5BM5hLcGzjKi5G	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 01:57:34.54157+05:30	2026-07-01 01:42:03.547539+05:30
498c31e3-e75e-4eed-965f-30d9852778a2	653787d1-1959-4534-966a-fbba82665456	$2a$08$j0Km.7smxT42JeZU.ieMUurOaQJ6zFk/psyU2vKOjg2CIhBS1/u4W	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 02:12:43.381644+05:30	2026-07-01 01:57:34.566008+05:30
1b7b9c39-c2ac-497a-884a-8d6970c714cb	653787d1-1959-4534-966a-fbba82665456	$2a$08$dVMGQkd0Eotd71S3MuX6lO/53mEGzX.8D5NQg/T2Ge4J4k48wIGjC	\N	\N	2026-07-30 22:47:58.968+05:30	2026-07-01 14:47:02.111321+05:30	2026-07-01 02:12:43.408941+05:30
e6766cf1-a9fb-4bcb-a084-9072d0c70ed8	653787d1-1959-4534-966a-fbba82665456	$2a$08$bhmOPEibGTGr8h3x.S6rnuSjU8YprV1vvuIzCub2Bu5qaisGUGEPy	\N	\N	2026-07-30 22:47:58.968+05:30	\N	2026-07-01 14:47:02.212721+05:30
1bb55ee9-41a2-4f21-b884-ae48418273fb	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$oKwm/QoEhMN4wO/e8haUG.dnSnn6UZQdqyncr/K6KnInBfmhwZFc.	\N	\N	2026-07-31 14:47:24.731+05:30	2026-07-01 16:17:58.007897+05:30	2026-07-01 14:47:24.731736+05:30
e9ef0c57-7975-454f-954e-cf4da8f08134	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$pXwvUXIdyssyhYLrqrmqju5We1x7AyIaKM4AGq89ihXwpIngOBUD6	\N	\N	2026-07-31 14:47:24.731+05:30	\N	2026-07-01 16:17:58.035399+05:30
467078e1-5cd1-4dcb-a278-f02cb5e70bb8	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$/apuOBvbaRm73xHYA13CxOX5aWFaNCjjwjk48I6qtAm.mB8/.zmoO	\N	\N	2026-07-31 16:29:12.553+05:30	\N	2026-07-01 16:29:12.553652+05:30
143d6ab1-225b-4916-9cdb-c41dd2c27c5a	653787d1-1959-4534-966a-fbba82665456	$2a$08$iCnxAnLLO7njOTJg/HW/LeodNdA0e3o9DOyspM0Rpq6GU5/9CDV2a	\N	\N	2026-07-31 16:18:09.979+05:30	2026-07-01 16:34:24.258856+05:30	2026-07-01 16:18:09.979423+05:30
1746f100-d3af-4d3e-a3d4-9d9319fffc61	653787d1-1959-4534-966a-fbba82665456	$2a$08$6bA9Cv0DuhA30/cpAgg2Wu/1EPtxmrV8CVj4bYFGl4pGlO22VfHjm	\N	\N	2026-07-31 16:18:09.979+05:30	2026-07-01 16:49:38.945321+05:30	2026-07-01 16:34:24.280352+05:30
01669232-2bcd-499c-af6a-59a3da73db6a	653787d1-1959-4534-966a-fbba82665456	$2a$08$Y0DAyvtZUKZTz40.bZilIeWNOpkZj/mp3eyiuteHE/T5IrnagGsVC	\N	\N	2026-07-31 16:18:09.979+05:30	2026-07-01 17:05:10.933853+05:30	2026-07-01 16:49:38.970222+05:30
2e5bed40-b267-47cb-b63c-7cf5654c5912	653787d1-1959-4534-966a-fbba82665456	$2a$08$vXQNSSuaNkka01vUOuiNXuUfpNbDoIttDuSKczkPsyVJnpWF.uQGu	\N	\N	2026-07-31 16:18:09.979+05:30	2026-07-01 17:33:09.911165+05:30	2026-07-01 17:05:10.959705+05:30
f4231368-2bf4-47b8-95e3-5cf4806e6309	653787d1-1959-4534-966a-fbba82665456	$2a$08$1KRedDt6sqw0H0x2KkIdxOUG11MS5U1B4XNSjaTw87Z8V0dfvFqWy	\N	\N	2026-07-31 16:18:09.979+05:30	2026-07-01 18:02:45.034881+05:30	2026-07-01 17:33:09.980879+05:30
1975069d-4914-4f73-bbce-7db1fb04a9a7	653787d1-1959-4534-966a-fbba82665456	$2a$08$EUQQsHN41950sA2q0wGFq.6SpP4NOqgUPT4eAUB8VeWwLEOhqQDEq	\N	\N	2026-07-31 16:18:09.979+05:30	\N	2026-07-01 18:02:45.05867+05:30
fe1ab932-c575-4b73-a516-95811fd7e076	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$nkYjD6Ed0EI4kGLIpZO5HedadCWt/x5pAEG3IMlhFNOU60Aw6qAlS	\N	\N	2026-07-31 18:47:38.883+05:30	\N	2026-07-01 18:47:38.884292+05:30
95eb2d4c-6218-4400-89fd-95620a13ca7b	653787d1-1959-4534-966a-fbba82665456	$2a$08$2lb6yj92/WgbIZKPOs92t.GKtJmos3IM9ByPu2DkXjrBPV3SKGVfK	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 01:11:01.141881+05:30	2026-07-02 00:44:10.647672+05:30
1e178bb4-0778-420b-ad15-63a09698d7c2	653787d1-1959-4534-966a-fbba82665456	$2a$08$i5/A7jaWl2m4FnZll93jsu0FleqOqUBUNDnPF5TvatG/4W5nvMHyW	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 01:42:28.448675+05:30	2026-07-02 01:11:01.402101+05:30
66e1b3b8-5e03-43d4-aaa8-c9932c6c0293	653787d1-1959-4534-966a-fbba82665456	$2a$08$KF/eAFko0IEvlnp6sFmcwerHtQAOCPv70uhvm0570BfAwBeiTjU3i	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 01:57:32.335478+05:30	2026-07-02 01:42:28.472207+05:30
f33eec54-8836-41ca-b6e1-521de610545d	653787d1-1959-4534-966a-fbba82665456	$2a$08$YhYz2LzyG7T3DUdS7.e06.kVqMgrWWiWitT19KaFhPIRSPiZ.20ES	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 02:16:53.035725+05:30	2026-07-02 01:57:32.359508+05:30
ed99f8d5-acad-4e56-9647-c010acd3fd83	653787d1-1959-4534-966a-fbba82665456	$2a$08$R5Dqpn1nsnyUojd5RZWgG.9FW.xL4DSKAwt/C/ai9X2ky93HD3gim	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 02:49:00.51054+05:30	2026-07-02 02:16:53.061303+05:30
23b48e20-db3a-4165-b441-c9adbd947a45	653787d1-1959-4534-966a-fbba82665456	$2a$08$p54xwANr3JZVVUYrZiuEdeJN5JMPOxtlS//GdLQ9A1pa7nNuEldN.	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 03:07:19.522183+05:30	2026-07-02 02:49:00.534146+05:30
2896b981-7229-4906-b67e-9db434273661	653787d1-1959-4534-966a-fbba82665456	$2a$08$4I.2IdZ0AruGg67kQlWVYemLjC6CGBgHfD.5S3rpC1N5qBlvXVHIu	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 03:39:31.796384+05:30	2026-07-02 03:07:19.544451+05:30
6c2c18f1-4b7a-433d-bee0-db867acbc789	653787d1-1959-4534-966a-fbba82665456	$2a$08$IzNrZrPpbmPmphZlbsZRL.swrpj2BJBg4oc0mFAYrBvP5MIf2oNtm	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 04:01:37.556449+05:30	2026-07-02 03:39:31.815837+05:30
53b198fb-4385-4ec2-a015-75d3d880e190	653787d1-1959-4534-966a-fbba82665456	$2a$08$eqL1jFgKeQl364ez7MkGA.Joan4pxJAL3tcg75oGEZR2gfvSquopa	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 04:18:29.225552+05:30	2026-07-02 04:01:37.58338+05:30
d38a2acb-77ff-49e6-9a2b-a71213ed70f7	653787d1-1959-4534-966a-fbba82665456	$2a$08$Ve2JJOJSvw4e1wkZcpRwA.axMtk4Dzgxmh3cD.kVODpJf52YUAeha	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 04:40:35.616991+05:30	2026-07-02 04:18:29.244747+05:30
fcd9b304-9040-4d3d-b64f-8ad00ed78408	653787d1-1959-4534-966a-fbba82665456	$2a$08$MZsYYcZzvSzfaUmnAG.r3eUaZ.jYw9Cy5kFpMUJ7w0/8vn4X/LQi6	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 05:07:12.349081+05:30	2026-07-02 04:40:35.638762+05:30
0e04b9fc-9195-4b2c-8292-2254bfad9d01	653787d1-1959-4534-966a-fbba82665456	$2a$08$dTbUty/Tc8BKgfLZK34TGukOq/UWeZl4Nnwddzw.EN0nzV7XIWRXW	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 05:30:18.527859+05:30	2026-07-02 05:07:12.373027+05:30
f512ad64-89b9-4a91-b2b2-4cf6e1e71a78	653787d1-1959-4534-966a-fbba82665456	$2a$08$z2BBvQn2KHUzWPTsXwMV4.2ACPIS8dmqtZSPjPgbY7PAQLykhlA9S	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 06:02:27.021059+05:30	2026-07-02 05:30:18.552547+05:30
1f708554-ee9e-4b5f-8731-515101e03560	653787d1-1959-4534-966a-fbba82665456	$2a$08$i5uNZ0hq4j64WcL2iDRMY.Fvp2QwUlAARP/IjFOXGGGTvFxEEOEee	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 06:20:03.573309+05:30	2026-07-02 06:02:27.042021+05:30
d8cbc7c8-cd4f-4d0b-be34-aa6bda6c8a27	653787d1-1959-4534-966a-fbba82665456	$2a$08$.mkqHUf4zGCNfW47RYpax.Pp5RR1RnVt1m1DajfdfIWTOiEfaQBXq	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 06:44:45.681963+05:30	2026-07-02 06:20:03.592963+05:30
56b8c636-59e7-4219-bde8-8984bad79f11	653787d1-1959-4534-966a-fbba82665456	$2a$08$YiMp6YXqUsh2s6vdsFGHQu.LwCOMyoO6k7XNDCDo5Vdp5wkknhnfG	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 07:05:54.042414+05:30	2026-07-02 06:44:45.703602+05:30
9a56f699-9718-4884-8c9b-721fe19e0e3e	653787d1-1959-4534-966a-fbba82665456	$2a$08$Z3nv1I6zvHIKQcZO.DtMnerVsTBFxCEqQMMgs1gqHKpcd5VbLMujC	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 07:25:32.099836+05:30	2026-07-02 07:05:54.064688+05:30
cd4381cb-61ac-473e-b4f1-3f95460843c5	653787d1-1959-4534-966a-fbba82665456	$2a$08$Q9hb/CCF.QkCtdVtkGYOBuGcUOYZpqu/V6/MP3CCuY67.OOavr2Xe	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 07:49:22.1352+05:30	2026-07-02 07:25:32.120075+05:30
ca34fa7b-67ee-47cb-83b2-4dfccaadb6c2	653787d1-1959-4534-966a-fbba82665456	$2a$08$X6Hv4jA6polrOl3zo8/URuJj3im.vjuvB4WUbVB372Gm5aVI8Wjw2	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 08:08:22.599724+05:30	2026-07-02 07:49:22.160956+05:30
78a81a53-1520-43b6-a7a2-c7862de83729	653787d1-1959-4534-966a-fbba82665456	$2a$08$QPk.uYYflrFCUmPxrmYUlu/LuTauL5AoDmUBd84LdrDdaRWCmAFxu	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 08:24:28.534034+05:30	2026-07-02 08:08:22.625043+05:30
67d95943-fadc-4eee-926e-061a7505260d	653787d1-1959-4534-966a-fbba82665456	$2a$08$ROU1BQIxyMmK/IBjDmsPTuqf/ZSh8mq.RaTK7r0r.c1Iww12oEKby	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 08:50:05.525615+05:30	2026-07-02 08:24:28.559247+05:30
6e26355d-850b-4f2d-9161-11811835174e	653787d1-1959-4534-966a-fbba82665456	$2a$08$4A1n0fK97FamJFKkeX4UvOQBzl8ah11LzIzpi4gr9m47xqy6UkNgG	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 09:07:48.660603+05:30	2026-07-02 08:50:05.552004+05:30
2179f3c0-0801-4172-81b4-55eeab4acea0	653787d1-1959-4534-966a-fbba82665456	$2a$08$/uS2vJuBrKxV0Ew/YKrSU.mDmbUKgSEBWSMT8qmbiu2FYQRmn317O	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 09:23:57.82698+05:30	2026-07-02 09:07:48.680601+05:30
d7517ce7-30f8-40ce-abe2-6567d50f70c1	653787d1-1959-4534-966a-fbba82665456	$2a$08$7LuwHKULqBFelMQtA1ue/OGTP.8JIQ7HNpH3ati.t6uHhM7gcF8se	\N	\N	2026-08-01 00:44:10.647+05:30	2026-07-02 09:42:26.851503+05:30	2026-07-02 09:23:57.847508+05:30
36872e9e-0572-4f0e-a2ce-f8c496b1d611	653787d1-1959-4534-966a-fbba82665456	$2a$08$uVgChSgBNFJ3rsLXTRI0W.D6WdckEWuY4MfFNT7CMGcg4IhlXHAHa	\N	\N	2026-08-01 00:44:10.647+05:30	\N	2026-07-02 09:42:26.876105+05:30
036b3f66-b68e-4d66-bfd4-31af1e008984	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Rh0oqmtNtNs2U57rBkWmQ.HQ.JZcToirHMuOT5TikdNhULqbNvciq	\N	\N	2026-08-01 18:13:28.224+05:30	2026-07-02 18:28:53.450344+05:30	2026-07-02 18:13:28.226028+05:30
84f77a72-10a6-4fbb-8c7b-87334d95ece2	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$RSWhu1gUMPny8fPtD3lBMu5rjoMFRcdsUEtAcGPxoSDWhVLXHB4xa	\N	\N	2026-08-01 18:13:28.224+05:30	2026-07-02 18:47:45.923725+05:30	2026-07-02 18:28:53.483367+05:30
e22241fc-f7a7-4f7c-a6ae-c00a5e7d63ad	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$8HEfGF/hqhg8BvOso/B6S.29jkLafQWFRlC7Pyqyjzxpa1ABsoDhC	\N	\N	2026-08-01 18:13:28.224+05:30	\N	2026-07-02 18:47:46.02334+05:30
4dee8bfa-b2d4-4465-b000-6b9f36c4237c	43d34950-ea35-4598-8c8f-2002fc5953f3	$2a$08$Fap3UYPKtsPxy2EEstUzgeMFEF/eBRd1p2KPPzHyiLaNcnBfe9qhK	\N	\N	2026-08-01 18:50:31.937+05:30	\N	2026-07-02 18:50:31.93808+05:30
bd266754-f306-4682-8ed5-b11a260eab05	653787d1-1959-4534-966a-fbba82665456	$2a$08$UeIx6Xil9ObxTuot8Mn3/.ggXKhuR67wWZ98KGU/R7RPq9o0LoDu2	\N	\N	2026-08-01 19:25:57.882+05:30	2026-07-02 19:43:41.394696+05:30	2026-07-02 19:25:57.883102+05:30
a8112506-df1c-47ff-9584-e6c32b3b9943	653787d1-1959-4534-966a-fbba82665456	$2a$08$gpvb1BjdChs0yHda4VAJ0O3mxZ5ywKZmARkCB.xIFWlS8ll16flai	\N	\N	2026-08-01 19:25:57.882+05:30	2026-07-03 16:13:01.380668+05:30	2026-07-02 19:43:41.44595+05:30
b1aa8dd6-fb2f-4275-a5aa-db9894f6125a	653787d1-1959-4534-966a-fbba82665456	$2a$08$gMAorsb6QRg6kSGUTqvxE.i1TyzA0.zsIDaLYWc9sKXGEHpXsUhjK	\N	\N	2026-08-01 19:25:57.882+05:30	2026-07-04 14:30:47.022754+05:30	2026-07-03 16:13:01.73676+05:30
a4819cbd-7384-4558-bec9-8c64be34d05a	653787d1-1959-4534-966a-fbba82665456	$2a$08$p0fBi0VQCjg0cZP/vC2QRuAgAJg4w0FxCrUnnLz0TZS2rLHE1G3e2	\N	\N	2026-08-01 19:25:57.882+05:30	\N	2026-07-04 14:30:47.047844+05:30
a7590ca8-f072-4102-b628-b78ef2221d3a	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$kMYcsavzNAtby9i2umcti.IsUy8tFszkuSMV4YUg0V8iWngBTC32y	\N	\N	2026-08-03 14:34:25.87+05:30	2026-07-04 14:57:10.684616+05:30	2026-07-04 14:34:25.870396+05:30
4578724b-659d-4dd3-ba65-9a8083182456	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$AWel6KCZGxFehoVWNJehU.XqiFXkBGb70W0DfY3i.rmB5C4X5ba1u	\N	\N	2026-08-03 14:34:25.87+05:30	\N	2026-07-04 14:57:10.710807+05:30
c8b31915-47e6-4cb5-9235-dc43ffd7d6ee	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$EcaT4L6pq5wKgIu7ZR04Buyn8tNzg/cM53wpKdlkVjf6QmKLK3FfS	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-04 15:30:03.596381+05:30	2026-07-04 14:58:16.898299+05:30
86929f6f-3ac8-413f-9a4b-abff09288fc7	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Do/lKlt52f/nrO1FttMSIu609Wiw.h7epIPbZfSDnJSVUZJ6Pje9C	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-04 16:21:29.437268+05:30	2026-07-04 15:30:03.62397+05:30
8c39dc07-0124-4de1-a4f5-e4219356b9e6	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$qVGO9ZsuI690GIxKB8nEMeVT9mxAGj7BGhusjCPYu/vZ9TS1k/80G	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 01:04:36.268646+05:30	2026-07-04 16:21:29.46173+05:30
3de6ce38-fdcc-4707-8c74-c2c37d7458f4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$WgY612r8aikmCdHNku.Iy.Mb0nwiEwfnO8PHb2vXwi8/78Qt3lliK	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 01:22:40.410277+05:30	2026-07-07 01:04:36.294998+05:30
0e657cd6-0e29-4a4f-9c82-a51d2e3ebd2a	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$OYOHUP9HR9iDtwk7CaMgyORd1/g.h8J/OwijkozT6GqvPcQIbi32a	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 01:38:19.330602+05:30	2026-07-07 01:22:40.434147+05:30
c09445d0-6013-4ec8-87cd-8ec649d8151c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$dslBNpRwwuQHPh3.IxnxpOaIrLCxj2nQSIQTubUESM1nSS7JP1iYu	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 01:53:21.501017+05:30	2026-07-07 01:38:19.357+05:30
b3bbee86-59a0-49d3-997d-6f9909745cd3	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$cMYqjRxhkNYMqZAv2drlN.VjoxHNCMjAqemm9TxGG6UvUPZJZAE.S	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 16:52:18.761761+05:30	2026-07-07 01:53:21.523769+05:30
c5d85f9b-6c4e-4e1a-9d2d-6517f7df9d92	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$mfpJEVLuTwZYFYGaP9Ik8OPNBDX.X/z8qmCgvhhF1LhBSc5cUG3b.	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 17:09:16.010065+05:30	2026-07-07 16:52:18.789317+05:30
cca4f915-a9fe-4a9f-83e6-bf10abd60927	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$72/ccnOa5yG6uh0lX6FrE.ODEeWcxQ.DeI5F4xI54eS.tXef8fpta	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 17:25:21.183247+05:30	2026-07-07 17:09:16.040148+05:30
62759274-4ed6-469b-8960-e21d3f8715e6	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$.ZE8KkenBIBucDx5EsOcYuJVvbYBdMxIGlbF5PzsNkK7jovvXQvxq	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 18:08:02.637349+05:30	2026-07-07 17:25:21.2336+05:30
483c7f77-a47e-43ee-916b-5bfe7f080f6c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$dHF/fSYOWiclDORvUmWvKuYw7e.QzZJjRjrdv1kIJ322cqpYrSoVS	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 19:20:35.578626+05:30	2026-07-07 18:08:02.66749+05:30
39e88325-c975-4ad1-a772-48b90cd7a62a	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$/KJPxmvVgoc6IX816S1.7OeSNNL7DY73XqNZnMSjtr1ha//RtbCAK	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-07 19:38:39.384774+05:30	2026-07-07 19:20:35.603687+05:30
49e1ce16-d9bc-413e-8e43-43e81d584c25	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$4tURbaFzJeMg5v62oVbDMuzNGTTTHACGSDF7FOUMIS/cx71nyA3NS	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-13 17:40:12.159238+05:30	2026-07-07 19:38:39.40827+05:30
2b982d90-1cb6-43e8-99ce-ce4dde43a690	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$/.qiGtXsTiZzqkMo72MRnOZxrwF9vf95FaEX2vnfpxPYrwxYmBJaG	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 16:32:25.571043+05:30	2026-07-13 17:40:12.315998+05:30
1ea964cb-c1dd-4104-a1c2-c33e2e7efe9b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$OUN2VToAhxGtlZWNeRCCy.tmUB8PbvKw8sEpGM7/1i7tnBPDaAbjG	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 16:56:56.607937+05:30	2026-07-14 16:32:25.599644+05:30
05ab0280-12c0-437f-82d6-68689c47f747	653787d1-1959-4534-966a-fbba82665456	$2a$08$.msIJauCqUJBsnHIf6ihJOIxx60ZsnCDen/jY4zLWSN07m.PtMxui	\N	\N	2026-08-13 17:21:00.797+05:30	\N	2026-07-14 17:21:00.79783+05:30
7ec7f49f-4842-4870-9e8a-ee297a3ea114	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$TCQkUJgU06xiJ2XvFPEhOu/lubpbyvU9BIaIN/hUge4o9FDtl/1EK	\N	\N	2026-08-13 17:21:46.848+05:30	\N	2026-07-14 17:21:46.849136+05:30
dc2c8351-631d-4b24-9dc9-dbf1619d6626	653787d1-1959-4534-966a-fbba82665456	$2a$08$4TeED0G0VeuijOlCVuROeOCkVSjEdT54bNilWakW/jKlbexc4ezGu	\N	\N	2026-08-13 17:22:11.289+05:30	\N	2026-07-14 17:22:11.289609+05:30
aa199f90-246b-4802-be88-0b53ad30d4bc	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$kqhWIh5T9a.VvW/CGbhLV.yHKGpOYkyQ9bysj.4qocfS2P7l3ltQy	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 17:23:38.74861+05:30	2026-07-14 16:56:56.731832+05:30
6368471b-b267-464d-b8a7-68a539cabaa8	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$tsQi2oyPPoOgVhR3vgbCf.2p08cW0UWNm1MJRqzH7IuIqZsytiqXi	\N	\N	2026-08-13 17:22:35.479+05:30	2026-07-14 17:38:13.604114+05:30	2026-07-14 17:22:35.47932+05:30
9a472abd-9e9e-4763-8e0e-6c1dc6914ce5	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$CePgFEEanqcXAllKpJ.RX.wqT/OEao031TyyOkgkr8RUxKdGIH7na	\N	\N	2026-08-13 17:22:35.479+05:30	\N	2026-07-14 17:38:13.79222+05:30
bca7a123-6497-4478-91a5-2d0d7f50e908	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$mz7fNWcl6lonY2pG6R/9U.ReGrPPkJchEkR.rFSeXW5Ie16bcv0aC	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 17:50:14.406661+05:30	2026-07-14 17:23:38.916054+05:30
cf2f6ef7-56e2-4e30-8954-4addb2fe7d5a	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$5k66zfGW/5u6UOpLBe053eotXDJX5x2ocl5n5B9Nqm3qEFh1Yd.EO	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 18:09:08.124415+05:30	2026-07-14 17:50:14.57112+05:30
2e8ad8b4-4613-45aa-93c3-f72e60ed4d5e	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$qYehpoAfFXUyH1cufI8vi.XCRkknxPes1qX7L5dlJecwCUK0DXxpa	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 18:27:31.967151+05:30	2026-07-14 18:09:08.600995+05:30
f2eeceb5-e3c7-44f5-a1eb-42d4a4829181	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$5aneFpFzH6Bm0WgIsyWG6eoA2ZnWRpng.W7QS.v1zd8dSqkjVwaqy	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 18:43:31.548405+05:30	2026-07-14 18:27:31.99096+05:30
854db2eb-33c6-4ea7-8dfb-3a3bf15022ba	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$j5bi/L7oXBG2KkIV2JD61ufHLAChBi9oQsUcYC6e3cn7Jctoa581W	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 19:03:04.37285+05:30	2026-07-14 18:43:31.575753+05:30
08633c2b-2a64-4ed4-a175-eb7c73cbf396	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$FuuAIjnZPMQM/HEIFBrxzO3B0Aqwu67GE16AwUHc0pl9on69lZep6	\N	\N	2026-08-03 14:58:16.898+05:30	2026-07-14 19:18:06.832711+05:30	2026-07-14 19:03:04.402583+05:30
d0d8bb65-e690-4100-be22-19606b80ad81	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$..17uAGlFDx1ANcR2H.6Aut62tTGspKjcnPIQR0/3uEKBvUQphP9K	\N	\N	2026-08-03 14:58:16.898+05:30	\N	2026-07-14 19:18:06.878246+05:30
650a1252-68ce-44a8-9b20-84796aa09984	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$s376NzjPxdUR0Vvu136U8.rVRNaCgkI34bV6gd4MlRQpF98P0ixtW	\N	\N	2026-08-13 20:31:18.455+05:30	2026-07-14 20:48:58.464752+05:30	2026-07-14 20:31:18.456161+05:30
d9f207f1-f808-426d-9e0f-4a61d5cfaf7e	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Jiq0RfPed2Sqa7NB.v77VuX.8Q7U4IU/pBLfvGsohl0R2HFK1DdKW	\N	\N	2026-08-13 20:31:18.455+05:30	2026-07-14 21:19:38.068158+05:30	2026-07-14 20:48:58.828846+05:30
5cc53ec6-b3ae-44ce-bd2b-b736e4f89c01	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$GLf1YBwWMWofktXdDfyZQ.YJYDuPVAzbd6p0TCUjlo5qB9O5FSOmK	\N	\N	2026-08-13 20:31:18.455+05:30	2026-07-14 22:07:01.402189+05:30	2026-07-14 21:19:38.684455+05:30
ead8a424-8438-41ed-a39e-3fb2fad9c542	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$hkUVXGOFGTG79QqbGyyf1uFfRQU9cbcUz6jMoWdd.zKo8IVt7.4uS	\N	\N	2026-08-13 20:31:18.455+05:30	2026-07-14 22:23:09.263282+05:30	2026-07-14 22:07:01.428834+05:30
cb15fd1d-cf8e-4c4c-a8e1-211cbc9547ba	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$T2b0cGgYAE8KobTzanqWWOEN9tYms8dIgV9isf2NJo8w0unkTsnmS	\N	\N	2026-08-13 20:31:18.455+05:30	\N	2026-07-14 22:23:09.289393+05:30
d5635576-d662-41c8-b29b-b38c02440f2b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$2hIn2d8gSQU3mW3uTRLA9uBf61h2HXYwMthpJunvgdBXegll6ZtSe	\N	\N	2026-08-14 14:42:15.775+05:30	2026-07-15 15:00:15.73816+05:30	2026-07-15 14:42:15.775371+05:30
af30bce0-1d5f-43e2-8467-e9aef7a71e9e	653787d1-1959-4534-966a-fbba82665456	$2a$08$AWJmm38x1O0CMgLMx4EAhOb.7e7.57jQOCgid/KrB4di4YDXSas.W	\N	\N	2026-08-14 15:06:02.657+05:30	2026-07-15 15:37:35.620475+05:30	2026-07-15 15:06:02.657585+05:30
6675f139-c8dc-4de9-a286-33a5e8f7afff	653787d1-1959-4534-966a-fbba82665456	$2a$08$GgkhZ8vE1OZcO6obMhQnwuDeX3Yspnwt1ByuDklmzW51uMBIG3Eye	\N	\N	2026-08-14 15:06:02.657+05:30	\N	2026-07-15 15:37:35.642672+05:30
90f11bba-9991-4bb2-a6dd-93cb619f4847	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$W1a49LqktLm8lxMU2i8AAOFnq2cMp7cMOwQmTfV82Zwzof2VQgnXi	\N	\N	2026-08-14 14:42:15.775+05:30	2026-07-15 21:32:06.448523+05:30	2026-07-15 15:00:15.764896+05:30
6c683ea0-74a2-4de2-a273-165d9e2f17bc	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$OCu0RBmfF5x9l0q3EamfsOwHxuXfXJcsUwvJOLib86Py8vd431bBu	\N	\N	2026-08-14 14:42:15.775+05:30	\N	2026-07-15 21:32:06.476146+05:30
d49c6b94-894f-4bd9-8054-a7e7dc973c44	653787d1-1959-4534-966a-fbba82665456	$2a$08$8d6D7r6SpQZTE.GJ/4k/YuRb8ekAqEyshF1SKhLWVjdmV0f3Nx0SO	\N	\N	2026-08-14 21:44:39.365+05:30	2026-07-16 13:40:44.336624+05:30	2026-07-15 21:44:39.365261+05:30
e7a0b6ae-624e-4fe8-855b-f41e4f197c65	653787d1-1959-4534-966a-fbba82665456	$2a$08$6MAjmupPnTYn3Ke9kJHRq.D3dlojy4zgfB0t3LU2V1wTRh5r8zMRG	\N	\N	2026-08-14 21:44:39.365+05:30	\N	2026-07-16 13:40:44.363764+05:30
e5b142da-b10a-4650-8e82-8241e76bbcb1	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$2Th/7Jp2QGZpKI0sFHQBMeDk.w3Bqdps07M7ciDo0yvBMIz49y2l2	\N	\N	2026-08-15 13:42:24.291+05:30	\N	2026-07-16 13:42:24.291298+05:30
6d176e61-50e8-4410-90ee-0b0c200e5493	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$68A5U42m74pjzYJEKDWuReiZPvVxr.WiZwLECQoyvLxAJlVeMOzwW	\N	\N	2026-08-15 13:45:34.728+05:30	\N	2026-07-16 13:45:34.730555+05:30
5066b69e-1ae3-44d1-9e49-33a874128d7b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$h3D/4uHcpmt1uw2rE5Z5LO4BqDQbXUlM.SPzZUfhk67JWjdDMeOAy	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 22:07:58.755494+05:30	2026-07-16 21:47:07.674658+05:30
1f617da2-441c-45a8-aaf5-1fc3cf75fd07	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$Df9g2V9sQAKajG9dT.QF3Od.mnmihLLWGANOaG.DKmmG1.CMYWB6W	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 21:32:04.872884+05:30	2026-07-16 13:41:02.518534+05:30
a323271b-c3f6-40f2-8012-62bdeb353eac	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$t8EWU5EzVmQbB0CB7uSC/.YgGM13ErJo0trY5kmVogjvYp/zPgsG2	\N	\N	2026-08-15 13:41:02.518+05:30	\N	2026-07-16 21:32:04.873223+05:30
48d8ff41-48f7-4539-ba9b-6c3e9b839949	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$tYlVG/O1KRNYkJItxL1b3O18n2/IIsk.titq2JvI8Lu1DB4umH5MW	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 21:47:07.65213+05:30	2026-07-16 21:32:04.899962+05:30
c91ceb6d-5241-44a3-9cde-815717e46269	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$KUcuiQV9c.RigbzI9zOqVea7Q/Cf441X05AhRgMyT.LjZF/n8l7ae	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 22:33:34.693978+05:30	2026-07-16 22:07:58.778785+05:30
06c2130c-e5f2-4c95-a29f-9be7e74f435d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$4l3mftAS6jZlQR06euxes.XgrLyGOFKJEauchb/TumVotOQlv5djG	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 22:49:38.775985+05:30	2026-07-16 22:33:34.74273+05:30
5abb35d4-8a0b-4955-a1aa-5ff070c01a29	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$BfC2QchPnmFCVmChaBawrOBTzBYfzm9tdFZ8P3Cn1zFVQOZJK0jfK	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 23:12:30.2533+05:30	2026-07-16 22:49:38.805583+05:30
0fa5a015-a7c5-4993-a721-e4804fd5b1fb	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$xpsgYDoyVdTJ11ZjfJ.ekO2hllft5SDBKL.Vz.CKfwyzCEqPwR3QK	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 23:27:33.740469+05:30	2026-07-16 23:12:30.304196+05:30
6249cac2-9cc3-4b99-98d2-da1be09e27d2	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$F7jx0nrXsO1UxIpM2EWxmeZSE6cGrlSiG0hqevGc.G/EXRhzFBxaW	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-16 23:48:14.57341+05:30	2026-07-16 23:27:33.763234+05:30
221277a8-37c5-418a-aa7e-f007d1afddea	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$0wq9WLoiIgiTF4jD.JIEnOwsM9AGwWGDuKdlwipEvALwFuT61Cf.C	\N	\N	2026-08-27 13:22:29.498+05:30	2026-07-28 13:37:32.29682+05:30	2026-07-28 13:22:29.498657+05:30
91450f96-0e9b-4dd6-ad66-7bb93cc5b083	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$4ELJ/VK3MU0/Svl36mlYtuU7no9lvud3eAoKptgjFkAxwSi0SCXce	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 00:11:15.065984+05:30	2026-07-16 23:48:14.599575+05:30
7f033d17-c332-48ca-9369-d0f834bdf01b	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$xnQ9PBOgPg6ca6iclbh0JO1W/8xBPJc2Bl6Rvjkox75cVE9hjZ5mi	\N	\N	2026-08-15 13:41:02.518+05:30	\N	2026-07-17 00:11:15.085255+05:30
2a7d72b3-b18f-457d-80f3-4f4bc199fca3	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$.cb93u.f9psU5mPhQMRe9OvHQr7fmn0lIAp3NgAPGvABUvgAXgnZa	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 00:26:57.298119+05:30	2026-07-17 00:11:15.103194+05:30
50fedd9d-ff3f-4199-9e58-2353fbcdff0e	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$yW1xKpLYRlI5JU6t9zevUOwWsyfk9WRgNVS.bF1vMkbJuxLZXuBFa	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 00:47:13.091455+05:30	2026-07-17 00:26:57.325105+05:30
d2fa3288-e910-4492-ba6b-0f92ffb8c1b2	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$9o.tL8wl3c.XeQh64F5nY.2GRMFUxdZzOnnbvMiydwux8/wLhI8Fq	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 01:08:19.273362+05:30	2026-07-17 00:47:13.116525+05:30
174b1de4-eb73-47c6-ba4b-5d0f4e16723f	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$H.Wbo7W3dY6uP0J5thTzlObPlO95bkowWrq9UrAEBdmPc.ylqGwAS	\N	\N	2026-08-15 13:41:02.518+05:30	\N	2026-07-17 01:08:19.51768+05:30
de09be1d-9adf-4e85-b4af-aea31c8fe056	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$w8h6q/sMgXjboJdeTtHajenF/iuItBBNVCcH/Ofs/XWS4eWexXG72	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 01:46:14.60165+05:30	2026-07-17 01:08:19.541498+05:30
ec23cbee-9edb-4695-bb21-91458fcd7150	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$1gAUFOTEv2OfklFwRBX4Ru2441PdwxEvLwpNomZxOTmXqC1gf1lXq	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 02:13:02.0666+05:30	2026-07-17 01:46:14.631015+05:30
d4a0b517-e863-4c4e-aa96-dd850a8e008d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$t4LB660T5LTJ3/UUN7jrp.4UgV69BdG5TuX26c6QtTQII6v4K.Lj6	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 02:28:08.003616+05:30	2026-07-17 02:13:02.118081+05:30
cca455dc-12fa-4cd6-87f2-c05a9aa5b1ce	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$T2UAJ6fH62lcMWJKDv2UiuT/jBJBo7/xG4W7zdFqNoBI4QqN7axQy	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 02:43:09.930282+05:30	2026-07-17 02:28:08.031118+05:30
6a730e77-f5bf-465d-a43f-bec2e437ed45	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$0FMR4DqOtFy/LOZIV5MTO.2sf0lRpVWBV.AzcLkIcEiyG1J/QhT/C	\N	\N	2026-08-15 13:41:02.518+05:30	2026-07-17 02:59:46.956504+05:30	2026-07-17 02:43:09.954623+05:30
d919b51d-3b57-4d5d-8b4d-30e9148436fb	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$nRftcRQCIux7c.jwNEcnMe381geWXFinwXEPa6JJb/ixIMirqRoN6	\N	\N	2026-08-15 13:41:02.518+05:30	\N	2026-07-17 02:59:47.064392+05:30
921d91b3-c891-4cfb-9b8f-82bf960e1eb1	653787d1-1959-4534-966a-fbba82665456	$2a$08$ad0XlVmNfkIaifZCuvlxXefeNtXwONx7hEHi.fbwzMG7FfvMDILP.	\N	\N	2026-08-16 03:03:39.296+05:30	\N	2026-07-17 03:03:39.296464+05:30
afbf7e81-e64c-4467-8263-ebb1d77c5862	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$MPA4CG0VRKqGqdSfw6f8weVj50AEoIxAG4wqoiA5XdpVfTULQ4TxS	\N	\N	2026-08-16 03:04:34.271+05:30	\N	2026-07-17 03:04:34.271221+05:30
2979bd6f-280f-4ba1-aaf6-5c907439ec01	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$LkBKMz0QqfJvkyVv68HokujCnuiNfH2BV4X5nq.MpcH53Zkdl0xyS	\N	\N	2026-08-16 03:14:43.429+05:30	2026-07-17 03:34:29.655827+05:30	2026-07-17 03:14:43.429336+05:30
c96d665f-fa63-43a5-888d-26b2dd9bb51d	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$9YIdm.z9XWW9LIcgzNhilesLwt9y5OF4RmzgTiRjAsUOLqmcArQku	\N	\N	2026-08-16 03:14:43.429+05:30	\N	2026-07-17 03:34:29.681637+05:30
b5750e98-54a6-48df-8d50-5c1fe99b14aa	653787d1-1959-4534-966a-fbba82665456	$2a$08$FgtFWHAH7efZeP7VYc0EGeweMA5dxLB7Ams4WkM/zmZXCCKOgL8Fa	\N	\N	2026-08-16 03:36:29.712+05:30	\N	2026-07-17 03:36:29.713059+05:30
a780d80f-4a9b-406f-b323-661ffd068db1	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$4rf3oTQhOCqy3NwQgvhBc.WIwL.CoiW7hFdfQ/i/pobnR9EsYDu3q	\N	\N	2026-08-16 03:56:19.008+05:30	\N	2026-07-17 03:56:19.009501+05:30
f4fb6b67-e4a1-4c09-94e8-a2f2ef9d7b5c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$wTzphMTtQ8qNjk6Q2jJ0buJUotCyZzyMItKMGGejZ3glLlpsfI8RK	\N	\N	2026-08-18 16:20:28.562+05:30	\N	2026-07-19 16:20:28.562403+05:30
75256cd3-23f4-475a-8d77-3c0510cfbe81	653787d1-1959-4534-966a-fbba82665456	$2a$08$Vo2Gwyutzzvd8IeRyqmrseUyT5f0sHaQ1Ml3Hx0u72JMBhW5GiuX.	\N	\N	2026-08-18 16:37:04.509+05:30	\N	2026-07-19 16:37:04.509988+05:30
c54f888a-e0a7-4aa9-9b7b-7bdf6fc2791d	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$MfzIRPKzC2Y1oQ2JKqnC7.1iz1xHkyscNoXy9SAB6eLckNf77ouga	\N	\N	2026-08-18 16:43:34.271+05:30	2026-07-19 17:01:38.284481+05:30	2026-07-19 16:43:34.271938+05:30
9e4be8de-0bda-43d5-897e-f344abc0de5a	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$ns3DYl/YBEpSjWsakvHbUeGISNA7cRnFRbV2ytLfOrlazYUEm6.li	\N	\N	2026-08-18 16:43:34.271+05:30	2026-07-19 17:21:34.628553+05:30	2026-07-19 17:01:38.310585+05:30
56d59d77-7b05-4d20-b52c-5019341884eb	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$fYDZSlPoo/OGYYl7VoI9O.OYJ/tzkN8wErdH7MsnqY/LjXmK61Qk6	\N	\N	2026-08-18 16:43:34.271+05:30	2026-07-19 18:20:03.842819+05:30	2026-07-19 17:21:34.654042+05:30
b3348f15-f6a9-45de-80ab-3dcc3eafb103	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$NAbPKWg7cRlFblWo800n0.ENawbvvKjuvE0wxRkhbGEt0Vwm1T6dK	\N	\N	2026-08-18 16:43:34.271+05:30	\N	2026-07-19 18:20:03.937623+05:30
3df3fc96-64c2-4e27-8af0-47e8fa678325	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$3.a/PsHGPYFoBTidOsuU1e1AwD4y1FprTQec.8Fma94eqzkrP29Q2	\N	\N	2026-08-19 15:31:47.83+05:30	\N	2026-07-20 15:31:47.831243+05:30
828466f5-5a07-404f-b88b-c202f4172bfe	653787d1-1959-4534-966a-fbba82665456	$2a$08$YxQBEdvS/fOLsn/Q9CtQhu1v6y.Zun.SSC/Vvsi1hJGtnrJL91j4e	\N	\N	2026-08-19 15:32:44.293+05:30	\N	2026-07-20 15:32:44.293292+05:30
1be80045-99b6-4e31-95a4-051f122c2467	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$VvyO0hdiZWt/ZYU7zMdlC.MGSLwZpGKD.SBJhwuBSFaX/cC6dYsDe	\N	\N	2026-08-21 02:42:55.631+05:30	2026-07-22 02:58:17.194137+05:30	2026-07-22 02:42:55.631776+05:30
3f52b353-de7c-41f9-a8f9-673e4220b85f	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$f8LN5NgpalDq0IFI/2F5LeRU6tWzMv6lcU1Jc6DT4YDvpu4G4r6ge	\N	\N	2026-08-21 02:42:55.631+05:30	\N	2026-07-22 02:58:17.219292+05:30
7d58269f-1c4e-4434-a7f7-0c2706f48184	653787d1-1959-4534-966a-fbba82665456	$2a$08$fo3I/nkDCDgeDZArS0W2KuetpFsF10R1kPp9mPyBMNIfcOt17X88S	\N	\N	2026-08-21 03:07:50.823+05:30	\N	2026-07-22 03:07:50.823886+05:30
707deefa-2937-4939-bdcc-7cfcc4da44ab	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$u9Xr3w1SJj9T6oZHb2eRfeCPIXYRdXKNNQYXlDu9nCKh/qEf1jkyC	\N	\N	2026-08-21 03:09:48.926+05:30	2026-07-27 01:12:48.091416+05:30	2026-07-22 03:09:48.92711+05:30
2ae6ba44-4491-4577-9acc-e1b5dea09485	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$4/434dj1dKfWcnEPO1xuAefTfFlbCMH7/qAdb/Ht4b1ds/YMqoxPi	\N	\N	2026-08-21 03:09:48.926+05:30	\N	2026-07-27 01:12:48.117905+05:30
39002489-fe69-44ac-aa52-ea30e088d6ed	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$wOTTZ5dGPo4ytO9ZIDLSOeTwBySudP2EFQF0oEhEfJ6PLdPN5ou4i	\N	\N	2026-08-26 01:18:05.256+05:30	2026-07-27 01:33:20.008733+05:30	2026-07-27 01:18:05.257292+05:30
c2db6d9d-9f96-4278-bdef-dc9eec059dc9	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$6br96qzvG5QvzjpqIjxRqu32YemSsXCo7KGMVNAweZmIJ3XH3ab3C	\N	\N	2026-08-26 01:18:05.256+05:30	\N	2026-07-27 01:33:20.032238+05:30
81db598a-7a67-466d-aa81-51d0c6d79d05	653787d1-1959-4534-966a-fbba82665456	$2a$08$8855Ql4Fr7S7VOxgAuM7B.YaLpfmCnvM5y2TVjrLXTVp6TllqqNS.	\N	\N	2026-08-27 13:29:47.426+05:30	2026-07-28 13:44:48.154978+05:30	2026-07-28 13:29:47.426548+05:30
1e178a9b-80ab-4563-84fd-105e75349e27	653787d1-1959-4534-966a-fbba82665456	$2a$08$mc6BMUBnLO/cV1kLudwhEeVtKpvEdgZvOvpCKAkT71NQBe1GNTp1m	\N	\N	2026-08-27 13:29:47.426+05:30	2026-07-28 14:00:03.231139+05:30	2026-07-28 13:44:48.178704+05:30
f2162227-1974-4077-96f7-17f0f36bec58	653787d1-1959-4534-966a-fbba82665456	$2a$08$E9H3kxtQOjzWe3UQW0rQjO/bgFoJTlX87mMjE7DrQnYMepZHiMnhe	\N	\N	2026-08-27 13:29:47.426+05:30	2026-07-28 14:15:06.063833+05:30	2026-07-28 14:00:03.325457+05:30
b55d3dec-7ffc-4e09-8f97-fc1fd325ce75	653787d1-1959-4534-966a-fbba82665456	$2a$08$NUPu4rRWyIZSXTPoWSzixOk9ACBkuEnMmBzhyNceIskHBe5T4gtNS	\N	\N	2026-08-27 13:29:47.426+05:30	\N	2026-07-28 14:15:06.0905+05:30
82e415d8-bdcb-4849-9fc9-7fe5fd503bd4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$mDfxKWzokIdmcwh.vv/szOLsuP/jH.LBVo74B9vnMEgN71BJ06GcG	\N	\N	2026-08-27 13:22:29.498+05:30	2026-07-28 21:06:56.645022+05:30	2026-07-28 13:37:32.33247+05:30
dfb8999c-82c3-4cd5-9419-b48f7325fbb4	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$b3cPcypbeJxin93unyYYIupGcfFOfYA2JY8NreGsbCl7zzZRwO.2K	\N	\N	2026-08-27 13:22:29.498+05:30	\N	2026-07-28 21:06:56.669495+05:30
d4a3d169-b91e-4b87-833a-def16650d61f	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$/V3S3nW.EQ2dsUQnt3cjCeMZ1L3EImX3dqWmoPx9x/gBS4Tog/l6C	\N	\N	2026-08-27 21:11:11.719+05:30	\N	2026-07-28 21:11:11.719993+05:30
8246efb1-fc90-4bbf-822f-a7a55d1a64f8	d7b7449d-4d06-42ad-8827-40604eba283b	$2a$08$z5onxuET1LNC/THmhkf4Ger7OpVxywc7edLzfvOdhM5bLqegbXjx2	\N	\N	2026-08-27 21:55:01.708+05:30	\N	2026-07-28 21:55:01.70871+05:30
925f2d75-d420-4950-9405-9199c968d7da	653787d1-1959-4534-966a-fbba82665456	$2a$08$wIMZ3GtX5M0aE.4H23FyH.3h9BMokv8ImwFTarYyyYCFMDFFFByT2	\N	\N	2026-08-27 21:45:59.736+05:30	2026-07-29 00:40:14.842721+05:30	2026-07-28 21:45:59.736855+05:30
e84cf484-801b-4d10-8385-5f668bcddc2d	653787d1-1959-4534-966a-fbba82665456	$2a$08$H/VW1KZkvxqmSe8eR31qN.v8URoeR/ni7bL5nZ/FNJlJ.iV3157/C	\N	\N	2026-08-27 21:45:59.736+05:30	\N	2026-07-29 00:40:14.869659+05:30
54f5f512-b9a9-4df3-9c60-dfea866eda6c	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$AiKMmj/hQg4qbOkdb.BzQuHI6n86t3eVV5i6FKMlie82LZxEHkvxu	\N	\N	2026-08-28 00:40:29.35+05:30	2026-07-29 00:55:44.378785+05:30	2026-07-29 00:40:29.351106+05:30
5eaf3447-039e-4296-9282-37bb9388ef51	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$gIHn2k00lijwrWI2WA1UC.uDezr0.XG4BPX9S8OJbro.9n2wtyGra	\N	\N	2026-08-28 00:40:29.35+05:30	2026-07-29 01:22:19.258052+05:30	2026-07-29 00:55:44.403959+05:30
06b878b9-3e7b-4b0f-9290-75d72b1bdfa8	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$ZWWKFRTqSYoNqS2hsC/sjOQR0P8V1s1tAGHTk7b5q2fY74bh/HYaq	\N	\N	2026-08-28 00:40:29.35+05:30	2026-07-29 20:45:23.900708+05:30	2026-07-29 01:22:19.28624+05:30
2626f0bc-c693-4454-978d-d937bb17a4e8	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	$2a$08$DsqWVeVsoizeJxONaeqVxebQ8A8gHE2qirLQrIW0f0RRcmXengLrq	\N	\N	2026-08-28 00:40:29.35+05:30	\N	2026-07-29 20:45:23.924095+05:30
\.


--
-- Data for Name: security_logs; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.security_logs (id, seller_id, event, ip_address, device_fp, metadata, severity, created_at) FROM stdin;
\.


--
-- Data for Name: security_settings; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.security_settings (id, rule_key, rule_name, is_enabled, threshold, action, description, updated_at) FROM stdin;
58e7711b-4579-48b7-8c6b-c5f6890aa3e8	kyc_verification	KYC Verification	t	{"mandatory": true}	block	Verify merchant KYC before enabling shipping	2026-06-24 18:50:48.527447+05:30
003083bb-52f6-473f-8bd8-d49add19f73e	mobile_otp	Mobile OTP Verification	t	{}	block	Require OTP verification for mobile number	2026-06-24 18:50:48.527447+05:30
f3b88fd1-bd62-4819-8e89-f3c70cb8f97b	email_verification	Email Verification	t	{}	block	Require email verification before first order	2026-06-24 18:50:48.527447+05:30
94a0a896-e8d0-4f2b-aba6-b17dd8bee200	security_deposit	Initial Security Deposit	f	{"amount": 500}	block	Require wallet deposit before first shipment	2026-06-24 18:50:48.527447+05:30
5675fb75-c53e-47f0-bc0e-c9a5e0bcca46	new_merchant_limit	New Merchant Order Limit	t	{"daily": 10, "weekly": 50, "monthly": 200}	block	Throttle new merchant order volumes	2026-06-24 18:50:48.527447+05:30
a43bd8a1-d222-4c20-aada-c9dfde5c2dbf	credit_restriction	Credit Restriction	t	{"manual_approval": true}	block	No auto credit for new merchants	2026-06-24 18:50:48.527447+05:30
4ac6cecb-f103-45b7-a750-ac0e507b80d7	cod_restriction	COD Amount Restriction	f	{"max_amount": 1000}	flag	Limit COD order value for new merchants	2026-06-24 18:50:48.527447+05:30
d74f35ff-8c58-4980-9638-d32dc24b8c1b	fake_mobile_detection	Fake Mobile Detection	t	{"blocked": ["9999999999", "8888888888", "7777777777", "6666666666", "1111111111", "0000000000"]}	block	Block known fake/test mobile numbers	2026-06-24 18:50:48.527447+05:30
751b16bf-78a7-4148-a787-43987e57a115	address_quality	Address Quality Check	t	{"min_length": 30}	flag	Reject addresses that are too short or incomplete	2026-06-24 18:50:48.527447+05:30
2d154929-cad9-467f-b1b7-92d3c4952754	duplicate_order	Duplicate Order Detection	t	{"lookback_days": 30}	flag	Detect duplicate orders by mobile/address	2026-06-24 18:50:48.527447+05:30
54c84e64-7cec-41d2-8345-3eb65db2e485	duplicate_upload	Duplicate Upload Detection	t	{}	flag	Detect same bulk file uploaded twice	2026-06-24 18:50:48.527447+05:30
cfdbb6cc-3e0b-4b34-b070-59e117d6cdee	awb_validation	Existing AWB Validation	t	{}	block	Prevent booking already-delivered shipments	2026-06-24 18:50:48.527447+05:30
9d5e8775-d88a-462c-b229-92e5963780b7	ip_monitoring	IP Address Monitoring	t	{"max_accounts": 3}	flag	Detect multiple merchant accounts from same IP	2026-06-24 18:50:48.527447+05:30
d66080c8-f055-4b8d-8b0b-480fa9f5dd7b	device_fingerprinting	Device Fingerprinting	f	{}	flag	Track browser/device for fraud detection	2026-06-24 18:50:48.527447+05:30
2879f523-3356-452a-900e-137cdd8ab042	high_rto_detection	High RTO Detection	t	{"warning_pct": 30, "critical_pct": 50}	flag	Flag merchants with abnormally high RTO rates	2026-06-24 18:50:48.527447+05:30
c8c1d05f-2218-485f-b5a0-21e362eed22a	risk_scoring	Risk Scoring System	t	{"threshold_high": 61, "threshold_medium": 31, "threshold_critical": 81}	flag	Auto-score merchant risk 0-100	2026-06-24 18:50:48.527447+05:30
adb6ca06-bdcc-45ad-ac07-2753edc89791	settlement_hold	COD Settlement Hold	f	{"hold_days": 3}	hold_cod	Hold COD settlements for suspicious merchants	2026-06-24 18:50:48.527447+05:30
d2399a6e-5686-4678-aac8-271fa67c00ed	auto_suspend	Auto Suspend on Critical Risk	f	{"threshold": 81}	suspend	Automatically suspend merchants scoring critical risk	2026-06-24 18:50:48.527447+05:30
f7a78652-9d76-4f5a-9bf9-06cf59a39ebb	auto_hold_cod	Auto Hold COD on High Risk	f	{"threshold": 61}	hold_cod	Automatically hold COD for high-risk merchants	2026-06-24 18:50:48.527447+05:30
6124c032-b5e7-4fac-986f-98663bd199f1	auto_freeze_wallet	Auto Freeze Wallet on Fraud	f	{"threshold": 81}	freeze	Automatically freeze wallet on detected fraud	2026-06-24 18:50:48.527447+05:30
da95f9fa-7e04-473e-9974-ab9770dad476	address_translation	Address Translation Engine	t	{"provider": "google", "min_confidence": 60, "auto_approve_above": 85}	flag	Detect Indian regional language addresses and auto-translate to English before booking	2026-06-24 18:50:48.556425+05:30
\.


--
-- Data for Name: sellers; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.sellers (id, user_id, business_name, business_type, gstin, pan, bank_account_name, bank_account_number, bank_ifsc, auto_allocate_courier, created_at, updated_at, account_manager_id, referral_code, referred_by, phone, website, notes, daily_order_limit, weekly_order_limit, monthly_order_limit, cod_amount_limit, security_deposit, merchant_level, risk_score, company_address, return_address, same_address, payment_cycle, credit_limit, auto_recover_cod, sales_manager_id, gst_verified, gst_trade_name, gst_constitution, gst_status, gst_address) FROM stdin;
193e566f-5994-49b9-9dab-3165f43d0bb0	43d34950-ea35-4598-8c8f-2002fc5953f3	Riya Fashion	Marketplace	27BBBBB0000B2Y6	BBBBB0000B	\N	\N	\N	t	2026-06-23 10:05:50.732928+05:30	2026-06-23 10:05:50.732928+05:30	\N	\N	\N	\N	\N	\N	0	0	0	0.00	0.00	1	0	\N	\N	f	Weekly	0.00	t	\N	f	\N	\N	\N	\N
e321ac05-a875-4a51-af48-0505e0e3c0e5	a74ceda3-bbbb-4fbd-b61c-0475ca7acc41	Test Store	\N	\N	\N	\N	\N	\N	t	2026-06-29 04:13:03.052041+05:30	2026-06-29 04:13:03.052041+05:30	\N	\N	\N	\N	\N	\N	0	0	0	0.00	0.00	1	0	\N	\N	f	Weekly	0.00	t	\N	f	\N	\N	\N	\N
307191e1-b0ac-4586-937c-ca8299f841b0	d0afe825-1c5f-4803-882b-09330b824207	Test seller	\N		\N	\N	\N	\N	t	2026-07-22 03:08:25.241982+05:30	2026-07-22 03:08:25.241982+05:30	\N	\N	\N	1234567890	\N	\N	0	0	0	0.00	0.00	1	0	surat	\N	f	Weekly	0.00	t	\N	f	\N	\N	\N	\N
62d61b1b-eccb-4a61-931e-84fa48fc66c6	0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	Arjun Textiles Pvt Ltd	D2C Brand	24ESPPR2326H2ZG	AAAAA0000A	\N	\N	\N	t	2026-06-23 10:05:50.732928+05:30	2026-07-29 20:54:26.757917+05:30	\N	\N	\N	\N	\N	\N	0	0	0	0.00	0.00	1	0	Plot 14, GIDC Sachin, Surat, Gujarat 394230	Plot 14, GIDC Sachin, Surat, Gujarat 394230	f	Weekly	0.00	t	\N	t		Proprietorship	Active	38, ASPIRE ROAD, Surat, Surat, Gujarat, 394101
\.


--
-- Data for Name: shipments; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.shipments (id, order_id, seller_id, store_id, awb_number, courier_id, courier_name, courier_code, status, label_url, booked_via, created_at, updated_at) FROM stdin;
ad2b5194-d61a-4a73-bc7b-feec82bec5db	d5b21fd3-f5da-488b-9917-cf584de269e0	62d61b1b-eccb-4a61-931e-84fa48fc66c6	90d7c882-614a-43c2-8aec-727825179a30	MOCK_AWB_1784190089370	252f894e-f9e6-47ea-b7b6-27c19a01fb17	XpressBees	xpressbees	delivered	\N	shopify_app	2026-07-16 13:51:29.374649+05:30	2026-07-16 13:56:31.705758+05:30
\.


--
-- Data for Name: smtp_configs; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.smtp_configs (id, name, host, port, secure, username, password_encrypted, from_email, from_name, is_active, is_default, last_tested_at, test_status, created_at, updated_at) FROM stdin;
bafa11a9-3761-4ce1-9d77-c78eee6867d1	Hostinger	smtp.hostinger.com	465	t	support@mozopost.in	Mozopost@Mail26	support@mozopost.in	Mozopost	t	t	2026-06-27 02:17:39.567755+05:30	ok	2026-06-27 02:05:13.803974+05:30	2026-06-27 02:05:13.803974+05:30
\.


--
-- Data for Name: staff_roles; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.staff_roles (id, name, display_name, permissions, description, is_system, created_by, created_at, updated_at) FROM stdin;
7c03c833-13b9-4253-801f-10647ee2e4df	operations_manager	Operations Manager	["view_merchants", "view_orders", "edit_orders", "cancel_orders", "view_wallet", "view_ndr", "resolve_ndr", "view_cod", "view_reports", "view_couriers"]	Full operations access — orders, NDR, pickups, tracking	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
24279425-96b3-46ee-bf42-86e87ec290e3	finance_manager	Finance Manager	["view_merchants", "view_wallet", "adjust_wallet", "export_wallet", "view_credit", "manage_credit", "view_cod", "release_cod", "view_reports", "export_reports"]	Full finance access — wallet, COD, credit, reports	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
ac40c08f-7f40-4de7-af47-e2a8fd4fa4c7	support_manager	Support Manager	["view_merchants", "view_orders", "view_wallet", "view_ndr", "resolve_ndr", "view_disputes", "resolve_disputes", "view_reports"]	Support access — tickets, NDR, disputes	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
6000fc81-5dc6-43fa-afe1-4a470fdd37bd	sales_manager	Sales Manager	["view_merchants", "create_merchants", "edit_merchants", "approve_merchants", "view_orders", "view_reports", "export_reports"]	Sales access — merchant onboarding, KYC, reports	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
1ae889ba-5cde-4f81-bc3f-7b39710fb0a6	kyc_executive	KYC Executive	["view_merchants", "approve_merchants"]	KYC review and approval only	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
064212b0-0abb-4891-a048-cac0d250288e	cod_executive	COD Executive	["view_merchants", "view_wallet", "view_cod", "release_cod"]	COD settlement and remittance	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
c502ec22-b2f4-4abc-b418-212901fda280	ndr_executive	NDR Executive	["view_orders", "view_ndr", "resolve_ndr"]	NDR resolution and reattempt management	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
ffd5d077-a2e8-4369-baf8-ee296330435e	courier_manager	Courier Manager	["view_couriers", "manage_couriers", "manage_rate_cards", "view_reports"]	Courier integrations, rate cards, API keys	t	\N	2026-06-23 14:24:16.286532+05:30	2026-06-23 14:24:16.286532+05:30
\.


--
-- Data for Name: store_integrations; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.store_integrations (id, seller_id, platform, store_name, store_url, api_key_encrypted, api_secret_encrypted, access_token_encrypted, sync_interval_min, auto_sync, import_pending, import_prepaid, import_cod, push_tracking, push_awb, status, is_active, last_sync_at, last_sync_orders, last_error, total_imported, created_at, updated_at, webhook_registered, uuid, refresh_token_encrypted, expires_at) FROM stdin;
d08bbc81-a156-4629-89f3-a989188354c9	193e566f-5994-49b9-9dab-3165f43d0bb0	shopify	My Shopify Store	https://mystore.myshopify.com	\N	\N	\N	15	t	t	t	t	t	t	idle	t	\N	0	\N	0	2026-07-13 17:42:15.320264+05:30	2026-07-13 17:42:15.320264+05:30	f	e7103a5c-c769-4013-8eba-967ed278032a	\N	\N
90d7c882-614a-43c2-8aec-727825179a30	62d61b1b-eccb-4a61-931e-84fa48fc66c6	shopify	My Store	https://store.myshopify.com	xyz	\N	\N	15	t	t	t	t	t	t	idle	t	2026-07-28 13:28:48.15663+05:30	0	\N	1	2026-07-16 13:47:05.049493+05:30	2026-07-28 13:28:48.15663+05:30	f	a1d6d8bb-38df-4caf-b972-eed1b1fdaaa6	\N	\N
\.


--
-- Data for Name: store_sync_logs; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.store_sync_logs (id, store_id, seller_id, status, orders_imported, orders_failed, error_message, started_at, completed_at) FROM stdin;
672daecd-f074-4a5f-8b2e-39f340664fb2	90d7c882-614a-43c2-8aec-727825179a30	62d61b1b-eccb-4a61-931e-84fa48fc66c6	success	0	0	\N	2026-07-28 13:28:47.100972+05:30	2026-07-28 13:28:47.100972+05:30
39a21251-1e83-4276-a469-ab5c9aeabd35	90d7c882-614a-43c2-8aec-727825179a30	62d61b1b-eccb-4a61-931e-84fa48fc66c6	success	0	0	\N	2026-07-28 13:28:47.829968+05:30	2026-07-28 13:28:47.829968+05:30
44e52cc8-714c-4f05-9146-0b5e40a090fe	90d7c882-614a-43c2-8aec-727825179a30	62d61b1b-eccb-4a61-931e-84fa48fc66c6	success	0	0	\N	2026-07-28 13:28:47.992363+05:30	2026-07-28 13:28:47.992363+05:30
c86082bc-ac73-4c87-a6c4-1c72d9921758	90d7c882-614a-43c2-8aec-727825179a30	62d61b1b-eccb-4a61-931e-84fa48fc66c6	success	0	0	\N	2026-07-28 13:28:48.155234+05:30	2026-07-28 13:28:48.155234+05:30
\.


--
-- Data for Name: tenants; Type: TABLE DATA; Schema: public; Owner: abhiradadiya
--

COPY public.tenants (id, name, slug, created_at) FROM stdin;
b9816b50-1480-4bd8-b6b8-6131024b9cdd	Mozopost	mozopost	2026-06-23 10:05:50.72503+05:30
\.


--
-- Data for Name: tickets; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.tickets (id, ticket_number, seller_id, order_id, type, subject, description, priority, status, created_at, updated_at, attachment_url) FROM stdin;
\.


--
-- Data for Name: tracking_events; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.tracking_events (id, order_id, status, location, description, event_timestamp, source, created_at) FROM stdin;
f311bddb-9224-432c-a3b3-13d56c28d3ab	d5b21fd3-f5da-488b-9917-cf584de269e0	booked	Origin Hub	Shipment booked via Shopify app	2026-07-16 13:51:29.37139+05:30	mock	2026-07-16 13:51:29.37139+05:30
9f2d796a-0084-44f2-9948-7de6985a078c	d5b21fd3-f5da-488b-9917-cf584de269e0	delivered	Hub	Arrived	2026-07-16 13:56:31.700199+05:30	shopify_app	2026-07-16 13:56:31.700199+05:30
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.users (id, tenant_id, email, phone, password_hash, first_name, last_name, role, status, kyc_status, email_verified, last_login_at, login_attempts, locked_until, created_at, updated_at, department, designation, kyc_rejection_reason) FROM stdin;
43d34950-ea35-4598-8c8f-2002fc5953f3	b9816b50-1480-4bd8-b6b8-6131024b9cdd	seller2@demo.com	9876543211	$2a$10$MFS.Kd6ea0JGn2eNaXBIpuWmHsSKoggAGFgB5ZET3pU/uBCvlRMEK	Riya	Shah	seller	active	verified	t	2026-07-02 18:50:31.858607+05:30	0	\N	2026-06-23 10:05:50.732928+05:30	2026-07-02 18:50:31.858607+05:30	\N	\N	\N
d0afe825-1c5f-4803-882b-09330b824207	b9816b50-1480-4bd8-b6b8-6131024b9cdd	owner@gmail.com	1234567890	$2a$10$Db6OOyXBoBnjWqsmKzg1XulvQ7GEklExoRKIlE0xNutg.BWWv6hnS	Test	owner	seller	pending_kyc	pending	f	\N	0	\N	2026-07-22 03:08:25.241982+05:30	2026-07-22 03:08:25.241982+05:30	\N	\N	\N
a74ceda3-bbbb-4fbd-b61c-0475ca7acc41	b9816b50-1480-4bd8-b6b8-6131024b9cdd	test_seller_new@demo.com	9876543210	$2a$10$/TC6Uyaieva/b7DToT50VuFUzmt8hwvOMOlwZNksc46Mh1o.Prrr6	Test	\N	seller	pending_kyc	pending	f	2026-06-29 04:13:45.523027+05:30	0	\N	2026-06-29 04:13:03.052041+05:30	2026-06-29 04:13:45.523027+05:30	\N	\N	\N
653787d1-1959-4534-966a-fbba82665456	b9816b50-1480-4bd8-b6b8-6131024b9cdd	admin@demo.com	9876500001	$2a$10$MFS.Kd6ea0JGn2eNaXBIpuWmHsSKoggAGFgB5ZET3pU/uBCvlRMEK	Rajesh	Kumar	master_admin	active	verified	t	2026-07-28 21:45:59.693538+05:30	0	\N	2026-06-23 10:05:50.732928+05:30	2026-07-28 21:45:59.693538+05:30	\N	\N	\N
d7b7449d-4d06-42ad-8827-40604eba283b	b9816b50-1480-4bd8-b6b8-6131024b9cdd	superadmin@demo.com	9876500002	$2a$10$MFS.Kd6ea0JGn2eNaXBIpuWmHsSKoggAGFgB5ZET3pU/uBCvlRMEK	Super	Admin	super_admin	active	verified	t	2026-07-28 21:55:01.662428+05:30	0	\N	2026-06-23 10:05:50.732928+05:30	2026-07-28 21:55:01.662428+05:30	\N	\N	\N
0805a50f-20e1-4fb9-b8f0-fca4c9a20a8e	b9816b50-1480-4bd8-b6b8-6131024b9cdd	seller@demo.com	9876543210	$2a$10$MFS.Kd6ea0JGn2eNaXBIpuWmHsSKoggAGFgB5ZET3pU/uBCvlRMEK	Arjun	Mehta	seller	active	verified	t	2026-07-29 00:40:29.328849+05:30	0	\N	2026-06-23 10:05:50.732928+05:30	2026-07-29 20:53:52.634392+05:30	\N	\N	\N
\.


--
-- Data for Name: wallet_transactions; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.wallet_transactions (id, wallet_id, type, amount, balance_before, balance_after, order_id, description, payment_gateway_txn_id, created_at) FROM stdin;
f747e8d8-5d76-455c-b4d2-0408f20fe15b	99d47702-a2cf-498e-891b-f2085d602c7a	debit	101.00	5812.00	5711.00	d947cd54-792b-4e8b-b896-7f500a29cc1f	Freight for bulk order MP2607000013	\N	2026-07-14 19:14:40.736404+05:30
134b024c-fb0c-4f90-9af3-ac537ba46efa	99d47702-a2cf-498e-891b-f2085d602c7a	credit	101.00	5711.00	5812.00	d947cd54-792b-4e8b-b896-7f500a29cc1f	Refund: Bulk booking failed for MP2607000013	\N	2026-07-14 19:14:40.814803+05:30
75bfc959-540b-43f8-ac4a-fdcd8947d031	99d47702-a2cf-498e-891b-f2085d602c7a	debit	101.00	5812.00	5711.00	d947cd54-792b-4e8b-b896-7f500a29cc1f	Freight for bulk order MP2607000013	\N	2026-07-14 19:19:26.03906+05:30
317b3731-2247-4d15-88df-899541552864	99d47702-a2cf-498e-891b-f2085d602c7a	debit	60.00	5711.00	5651.00	d5b21fd3-f5da-488b-9917-cf584de269e0	Freight — Shopify order SH12345TEST (MP2607000023)	\N	2026-07-16 13:51:29.351481+05:30
58195f8d-65fe-4839-80d3-6ac78770553d	99d47702-a2cf-498e-891b-f2085d602c7a	refund	60.00	5651.00	5711.00	d5b21fd3-f5da-488b-9917-cf584de269e0	Refund — order MP2607000023 cancelled via Shopify app	\N	2026-07-16 13:53:39.752282+05:30
c36e7d5b-5615-47aa-943f-0bd1d5c71a5d	99d47702-a2cf-498e-891b-f2085d602c7a	debit	83.00	5711.00	5628.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 21:47:52.57513+05:30
822cfb2a-add3-40e8-b702-df33e8446186	99d47702-a2cf-498e-891b-f2085d602c7a	debit	83.00	5628.00	5545.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 22:08:57.862261+05:30
8e9fc2ef-5546-4821-b483-3df0c6c5b0b7	99d47702-a2cf-498e-891b-f2085d602c7a	debit	83.00	5545.00	5462.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 22:36:38.03976+05:30
61afd86d-80a5-4911-99ad-4ab26aa3a068	99d47702-a2cf-498e-891b-f2085d602c7a	debit	83.00	5462.00	5379.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 22:45:32.802735+05:30
0498c9fa-46bf-4361-bd3b-c8c3fde94ff5	99d47702-a2cf-498e-891b-f2085d602c7a	debit	65.00	5379.00	5314.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 22:50:16.061513+05:30
804509ab-6f4b-4fc8-9dcc-1bfa5fb4fb18	99d47702-a2cf-498e-891b-f2085d602c7a	debit	65.00	5314.00	5249.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 23:13:40.810525+05:30
ce11cb2c-34b5-493a-a5fb-aab8fa94867b	99d47702-a2cf-498e-891b-f2085d602c7a	credit	65.00	5249.00	5314.00	f229d326-140d-45ba-802a-7e541fb77bee	Refund: Bulk booking failed for MP2607000024	\N	2026-07-16 23:13:40.940782+05:30
857131ca-fb9c-460e-9163-ce9aca38885f	99d47702-a2cf-498e-891b-f2085d602c7a	debit	65.00	5314.00	5249.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000024	\N	2026-07-16 23:17:23.296386+05:30
44321670-66ce-4c9f-a802-6635d00adb23	99d47702-a2cf-498e-891b-f2085d602c7a	credit	65.00	5249.00	5314.00	f229d326-140d-45ba-802a-7e541fb77bee	Refund: Bulk booking failed for MP2607000024	\N	2026-07-16 23:17:23.419943+05:30
e94cf76a-72b1-4331-b294-bd75fd51907e	99d47702-a2cf-498e-891b-f2085d602c7a	debit	65.00	5314.00	5249.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight for bulk order MP2607000025	\N	2026-07-16 23:23:36.674669+05:30
a640709b-6358-4ba6-b2a9-16a13d5a053d	99d47702-a2cf-498e-891b-f2085d602c7a	debit	83.00	5249.00	5166.00	3b9e92ed-039a-4e56-a322-089a71303df7	Freight for bulk order MP2607000026	\N	2026-07-17 00:39:02.096211+05:30
4dc57e64-9fe0-4840-8fcb-26b0c86fbd5b	99d47702-a2cf-498e-891b-f2085d602c7a	debit	83.00	5166.00	5083.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight — Bulk order MP2607000025	\N	2026-07-23 01:46:24.630958+05:30
a55086a7-de8c-429a-8764-aefe4f2e82a6	99d47702-a2cf-498e-891b-f2085d602c7a	credit	83.00	5083.00	5166.00	f229d326-140d-45ba-802a-7e541fb77bee	Refund: Bulk booking failed for MP2607000025	\N	2026-07-23 01:46:24.701793+05:30
fdd3da16-cba9-47b7-b150-e3773c670fb0	99d47702-a2cf-498e-891b-f2085d602c7a	credit	1000.00	5166.00	6166.00	\N	Manual credit: Razorpay payment successful (order_TIFvviEDVS1Ge4)	MANUAL_RZPAY_1	2026-07-27 01:37:59.029936+05:30
fcba499f-1bda-40dd-8c57-608947241017	99d47702-a2cf-498e-891b-f2085d602c7a	credit	1000.00	6166.00	7166.00	\N	Razorpay Wallet Recharge ₹1000.00 (pay_TIG36szKiRv4S0)	pay_TIG36szKiRv4S0	2026-07-27 01:39:32.864342+05:30
f286cda4-8f89-4595-a819-49fc8ffabfe1	99d47702-a2cf-498e-891b-f2085d602c7a	credit	1000.00	7166.00	8166.00	\N	Razorpay Wallet Recharge ₹1000.00 (pay_TIG3yGhdPhGdGP)	pay_TIG3yGhdPhGdGP	2026-07-27 01:40:23.561151+05:30
d358506a-ca53-4b78-a86b-cfcc36d5aef8	99d47702-a2cf-498e-891b-f2085d602c7a	credit	1000.00	8166.00	9166.00	\N	Razorpay Wallet Recharge ₹1000.00 (pay_TIqnju6Or9RB5S)	pay_TIqnju6Or9RB5S	2026-07-28 13:36:40.29473+05:30
4c3b823b-fa71-4f8f-9d0a-6b8a7163df86	99d47702-a2cf-498e-891b-f2085d602c7a	debit	60.00	9166.00	9106.00	f229d326-140d-45ba-802a-7e541fb77bee	Freight — Bulk order MP2607000025	\N	2026-07-28 13:37:22.707054+05:30
\.


--
-- Data for Name: wallets; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.wallets (id, seller_id, balance, credit_outstanding, low_balance_alert_threshold, created_at, updated_at) FROM stdin;
a4acd01e-5664-42f6-b544-80faa0188901	193e566f-5994-49b9-9dab-3165f43d0bb0	12450.00	2400.00	500.00	2026-06-23 10:05:50.732928+05:30	2026-06-23 10:05:50.732928+05:30
99d47702-a2cf-498e-891b-f2085d602c7a	62d61b1b-eccb-4a61-931e-84fa48fc66c6	9106.00	0.00	500.00	2026-06-23 10:05:50.732928+05:30	2026-07-28 13:37:22.707054+05:30
1318fd35-ea44-430d-be2f-33ba701d5f39	e321ac05-a875-4a51-af48-0505e0e3c0e5	0.00	0.00	500.00	2026-06-29 04:13:03.052041+05:30	2026-06-29 04:13:03.052041+05:30
98904252-3a79-4170-b81c-e75ca818ba32	307191e1-b0ac-4586-937c-ca8299f841b0	0.00	0.00	500.00	2026-07-22 03:08:25.241982+05:30	2026-07-22 03:08:25.241982+05:30
\.


--
-- Data for Name: warehouses; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.warehouses (id, seller_id, name, contact_name, contact_phone, address_line1, city, state, pincode, is_default, is_active, created_at) FROM stdin;
13c66c0a-07c5-4c57-883e-77dd20b6b0d2	193e566f-5994-49b9-9dab-3165f43d0bb0	Mumbai Office	Priya Shah	9876500003	203 Kamala Mills, Lower Parel	Mumbai	Maharashtra	400013	t	t	2026-06-23 10:05:50.732928+05:30
7e2257b7-66d9-4f94-934d-a902436d03bb	62d61b1b-eccb-4a61-931e-84fa48fc66c6	Surat Warehouse	Ramesh Patel	9876500000	Plot 14, GIDC Sachin	Surat	Gujarat	394230	f	f	2026-06-23 10:05:50.732928+05:30
0d6401c5-8e22-488f-a72f-b11391694e50	62d61b1b-eccb-4a61-931e-84fa48fc66c6	Surat warehouse	Abhi	7878787688	Mota varacha	surat	gujarat	394101	t	f	2026-07-02 18:54:11.606547+05:30
6e85ae2e-9ba5-4ab2-8a2f-4c3a4dc104a5	62d61b1b-eccb-4a61-931e-84fa48fc66c6	Test warehouse	6466576879	7678876545	mota varacha	surat	gujarat	394101	f	t	2026-07-07 01:05:31.596545+05:30
\.


--
-- Data for Name: weight_dispute_events; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.weight_dispute_events (id, dispute_id, event_type, description, user_type, user_id, created_at) FROM stdin;
\.


--
-- Data for Name: weight_disputes; Type: TABLE DATA; Schema: public; Owner: mozo_admin
--

COPY public.weight_disputes (id, seller_id, order_id, courier_id, seller_weight_gm, volumetric_weight_gm, courier_weight_gm, charged_weight_gm, difference_gm, difference_pct, seller_charged_amount, disputed_amount, status, reason, seller_remarks, admin_remarks, product_images, packaging_images, packing_video_url, invoice_url, approved_refund_amount, refunded_at, resolved_by, resolved_at, auto_flagged, escalated, created_at, updated_at, proof_video_url, proof_image_urls) FROM stdin;
\.


--
-- Name: admin_impersonation_logs_id_seq; Type: SEQUENCE SET; Schema: public; Owner: mozo_admin
--

SELECT pg_catalog.setval('public.admin_impersonation_logs_id_seq', 2, true);


--
-- Name: mozopost_order_seq; Type: SEQUENCE SET; Schema: public; Owner: mozo_admin
--

SELECT pg_catalog.setval('public.mozopost_order_seq', 26, true);


--
-- Name: ticket_seq; Type: SEQUENCE SET; Schema: public; Owner: mozo_admin
--

SELECT pg_catalog.setval('public.ticket_seq', 4, true);


--
-- Name: address_translations address_translations_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.address_translations
    ADD CONSTRAINT address_translations_pkey PRIMARY KEY (id);


--
-- Name: admin_impersonation_logs admin_impersonation_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.admin_impersonation_logs
    ADD CONSTRAINT admin_impersonation_logs_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: blacklist blacklist_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.blacklist
    ADD CONSTRAINT blacklist_pkey PRIMARY KEY (id);


--
-- Name: blacklist blacklist_type_value_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.blacklist
    ADD CONSTRAINT blacklist_type_value_key UNIQUE (type, value);


--
-- Name: cod_remittances cod_remittances_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.cod_remittances
    ADD CONSTRAINT cod_remittances_pkey PRIMARY KEY (id);


--
-- Name: courier_credentials courier_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.courier_credentials
    ADD CONSTRAINT courier_credentials_pkey PRIMARY KEY (id);


--
-- Name: courier_serviceability courier_serviceability_courier_id_pincode_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.courier_serviceability
    ADD CONSTRAINT courier_serviceability_courier_id_pincode_key UNIQUE (courier_id, pincode);


--
-- Name: courier_serviceability courier_serviceability_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.courier_serviceability
    ADD CONSTRAINT courier_serviceability_pkey PRIMARY KEY (id);


--
-- Name: couriers couriers_code_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.couriers
    ADD CONSTRAINT couriers_code_key UNIQUE (code);


--
-- Name: couriers couriers_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.couriers
    ADD CONSTRAINT couriers_pkey PRIMARY KEY (id);


--
-- Name: credit_facilities credit_facilities_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_facilities
    ADD CONSTRAINT credit_facilities_pkey PRIMARY KEY (id);


--
-- Name: credit_facilities credit_facilities_seller_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_facilities
    ADD CONSTRAINT credit_facilities_seller_id_key UNIQUE (seller_id);


--
-- Name: credit_transactions credit_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_transactions
    ADD CONSTRAINT credit_transactions_pkey PRIMARY KEY (id);


--
-- Name: email_logs email_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_pkey PRIMARY KEY (id);


--
-- Name: email_templates email_templates_event_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_templates
    ADD CONSTRAINT email_templates_event_key UNIQUE (event);


--
-- Name: email_templates email_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_templates
    ADD CONSTRAINT email_templates_pkey PRIMARY KEY (id);


--
-- Name: future_cod_requests future_cod_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.future_cod_requests
    ADD CONSTRAINT future_cod_requests_pkey PRIMARY KEY (id);


--
-- Name: global_settings global_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.global_settings
    ADD CONSTRAINT global_settings_pkey PRIMARY KEY (key);


--
-- Name: label_courier_templates label_courier_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.label_courier_templates
    ADD CONSTRAINT label_courier_templates_pkey PRIMARY KEY (id);


--
-- Name: label_courier_templates label_courier_templates_seller_id_courier_code_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.label_courier_templates
    ADD CONSTRAINT label_courier_templates_seller_id_courier_code_key UNIQUE (seller_id, courier_code);


--
-- Name: label_settings label_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.label_settings
    ADD CONSTRAINT label_settings_pkey PRIMARY KEY (id);


--
-- Name: label_settings label_settings_seller_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.label_settings
    ADD CONSTRAINT label_settings_seller_id_key UNIQUE (seller_id);


--
-- Name: margin_settings margin_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.margin_settings
    ADD CONSTRAINT margin_settings_pkey PRIMARY KEY (id);


--
-- Name: merchant_courier_access merchant_courier_access_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_courier_access
    ADD CONSTRAINT merchant_courier_access_pkey PRIMARY KEY (id);


--
-- Name: merchant_courier_access merchant_courier_access_seller_id_courier_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_courier_access
    ADD CONSTRAINT merchant_courier_access_seller_id_courier_id_key UNIQUE (seller_id, courier_id);


--
-- Name: merchant_risk_scores merchant_risk_scores_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_risk_scores
    ADD CONSTRAINT merchant_risk_scores_pkey PRIMARY KEY (id);


--
-- Name: merchant_risk_scores merchant_risk_scores_seller_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_risk_scores
    ADD CONSTRAINT merchant_risk_scores_seller_id_key UNIQUE (seller_id);


--
-- Name: ndr_records ndr_records_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.ndr_records
    ADD CONSTRAINT ndr_records_pkey PRIMARY KEY (id);


--
-- Name: notification_rules notification_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.notification_rules
    ADD CONSTRAINT notification_rules_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: orders orders_mozopost_order_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_mozopost_order_id_key UNIQUE (mozopost_order_id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: pickup_requests pickup_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.pickup_requests
    ADD CONSTRAINT pickup_requests_pkey PRIMARY KEY (id);


--
-- Name: pincode_master pincode_master_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.pincode_master
    ADD CONSTRAINT pincode_master_pkey PRIMARY KEY (pincode);


--
-- Name: rate_cards rate_cards_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.rate_cards
    ADD CONSTRAINT rate_cards_pkey PRIMARY KEY (id);


--
-- Name: referral_transactions referral_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referral_transactions
    ADD CONSTRAINT referral_transactions_pkey PRIMARY KEY (id);


--
-- Name: referrals referrals_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_pkey PRIMARY KEY (id);


--
-- Name: referrals referrals_referral_code_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_referral_code_key UNIQUE (referral_code);


--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: security_logs security_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.security_logs
    ADD CONSTRAINT security_logs_pkey PRIMARY KEY (id);


--
-- Name: security_settings security_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.security_settings
    ADD CONSTRAINT security_settings_pkey PRIMARY KEY (id);


--
-- Name: security_settings security_settings_rule_key_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.security_settings
    ADD CONSTRAINT security_settings_rule_key_key UNIQUE (rule_key);


--
-- Name: sellers sellers_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.sellers
    ADD CONSTRAINT sellers_pkey PRIMARY KEY (id);


--
-- Name: sellers sellers_user_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.sellers
    ADD CONSTRAINT sellers_user_id_key UNIQUE (user_id);


--
-- Name: shipments shipments_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (id);


--
-- Name: smtp_configs smtp_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.smtp_configs
    ADD CONSTRAINT smtp_configs_pkey PRIMARY KEY (id);


--
-- Name: staff_roles staff_roles_name_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_name_key UNIQUE (name);


--
-- Name: staff_roles staff_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_pkey PRIMARY KEY (id);


--
-- Name: store_integrations store_integrations_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.store_integrations
    ADD CONSTRAINT store_integrations_pkey PRIMARY KEY (id);


--
-- Name: store_sync_logs store_sync_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.store_sync_logs
    ADD CONSTRAINT store_sync_logs_pkey PRIMARY KEY (id);


--
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: public; Owner: abhiradadiya
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (id);


--
-- Name: tenants tenants_slug_key; Type: CONSTRAINT; Schema: public; Owner: abhiradadiya
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_slug_key UNIQUE (slug);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_ticket_number_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_ticket_number_key UNIQUE (ticket_number);


--
-- Name: tracking_events tracking_events_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.tracking_events
    ADD CONSTRAINT tracking_events_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: wallet_transactions wallet_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_pkey PRIMARY KEY (id);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (id);


--
-- Name: wallets wallets_seller_id_key; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_seller_id_key UNIQUE (seller_id);


--
-- Name: warehouses warehouses_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.warehouses
    ADD CONSTRAINT warehouses_pkey PRIMARY KEY (id);


--
-- Name: weight_dispute_events weight_dispute_events_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_dispute_events
    ADD CONSTRAINT weight_dispute_events_pkey PRIMARY KEY (id);


--
-- Name: weight_disputes weight_disputes_pkey; Type: CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_disputes
    ADD CONSTRAINT weight_disputes_pkey PRIMARY KEY (id);


--
-- Name: idx_at_lang; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_at_lang ON public.address_translations USING btree (detected_language);


--
-- Name: idx_at_order; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_at_order ON public.address_translations USING btree (order_id);


--
-- Name: idx_at_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_at_seller ON public.address_translations USING btree (seller_id);


--
-- Name: idx_at_status; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_at_status ON public.address_translations USING btree (status);


--
-- Name: idx_audit_created; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_audit_created ON public.audit_logs USING btree (created_at DESC);


--
-- Name: idx_bl_type_val; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_bl_type_val ON public.blacklist USING btree (type, value);


--
-- Name: idx_ct_facility; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_ct_facility ON public.credit_transactions USING btree (credit_facility_id);


--
-- Name: idx_ct_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_ct_seller ON public.credit_transactions USING btree (seller_id);


--
-- Name: idx_email_logs_created; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_email_logs_created ON public.email_logs USING btree (created_at DESC);


--
-- Name: idx_email_logs_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_email_logs_seller ON public.email_logs USING btree (seller_id);


--
-- Name: idx_email_logs_status; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_email_logs_status ON public.email_logs USING btree (status);


--
-- Name: idx_future_cod_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_future_cod_seller ON public.future_cod_requests USING btree (seller_id);


--
-- Name: idx_label_courier_templates_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_label_courier_templates_seller ON public.label_courier_templates USING btree (seller_id);


--
-- Name: idx_ndr_order; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_ndr_order ON public.ndr_records USING btree (order_id);


--
-- Name: idx_notif_user; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_notif_user ON public.notifications USING btree (user_id, is_read);


--
-- Name: idx_order_items_order; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_order_items_order ON public.order_items USING btree (order_id);


--
-- Name: idx_orders_awb; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_orders_awb ON public.orders USING btree (awb_number);


--
-- Name: idx_orders_created; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_orders_created ON public.orders USING btree (created_at DESC);


--
-- Name: idx_orders_moz_id; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_orders_moz_id ON public.orders USING btree (mozopost_order_id);


--
-- Name: idx_orders_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_orders_seller ON public.orders USING btree (seller_id);


--
-- Name: idx_orders_shopify_id; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_orders_shopify_id ON public.orders USING btree (shopify_order_id);


--
-- Name: idx_orders_status; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_orders_status ON public.orders USING btree (status);


--
-- Name: idx_rc_courier; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_rc_courier ON public.rate_cards USING btree (courier_id);


--
-- Name: idx_referrals_code; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_referrals_code ON public.referrals USING btree (referral_code);


--
-- Name: idx_referrals_referrer; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_referrals_referrer ON public.referrals USING btree (referrer_id);


--
-- Name: idx_risk_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_risk_seller ON public.merchant_risk_scores USING btree (seller_id);


--
-- Name: idx_rt_user; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_rt_user ON public.refresh_tokens USING btree (user_id);


--
-- Name: idx_seclogs_created; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_seclogs_created ON public.security_logs USING btree (created_at DESC);


--
-- Name: idx_seclogs_event; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_seclogs_event ON public.security_logs USING btree (event);


--
-- Name: idx_seclogs_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_seclogs_seller ON public.security_logs USING btree (seller_id);


--
-- Name: idx_shipments_awb; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_shipments_awb ON public.shipments USING btree (awb_number);


--
-- Name: idx_shipments_order; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_shipments_order ON public.shipments USING btree (order_id);


--
-- Name: idx_shipments_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_shipments_seller ON public.shipments USING btree (seller_id);


--
-- Name: idx_stores_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_stores_seller ON public.store_integrations USING btree (seller_id);


--
-- Name: idx_sync_logs_store; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_sync_logs_store ON public.store_sync_logs USING btree (store_id);


--
-- Name: idx_te_order; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_te_order ON public.tracking_events USING btree (order_id);


--
-- Name: idx_users_email; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_users_email ON public.users USING btree (email);


--
-- Name: idx_users_role; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_users_role ON public.users USING btree (role);


--
-- Name: idx_wd_courier; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wd_courier ON public.weight_disputes USING btree (courier_id);


--
-- Name: idx_wd_order; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wd_order ON public.weight_disputes USING btree (order_id);


--
-- Name: idx_wd_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wd_seller ON public.weight_disputes USING btree (seller_id);


--
-- Name: idx_wd_status; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wd_status ON public.weight_disputes USING btree (status);


--
-- Name: idx_weight_dispute_events_dispute_id; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_weight_dispute_events_dispute_id ON public.weight_dispute_events USING btree (dispute_id);


--
-- Name: idx_wh_seller; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wh_seller ON public.warehouses USING btree (seller_id);


--
-- Name: idx_wt_created; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wt_created ON public.wallet_transactions USING btree (created_at DESC);


--
-- Name: idx_wt_wallet; Type: INDEX; Schema: public; Owner: mozo_admin
--

CREATE INDEX idx_wt_wallet ON public.wallet_transactions USING btree (wallet_id);


--
-- Name: orders trg_order_id; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_order_id BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.generate_mozopost_order_id();


--
-- Name: tickets trg_ticket_number; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_ticket_number BEFORE INSERT ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.generate_ticket_number();


--
-- Name: address_translations trg_touch_addr_translations; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_addr_translations BEFORE UPDATE ON public.address_translations FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: courier_credentials trg_touch_courier_credentials; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_courier_credentials BEFORE UPDATE ON public.courier_credentials FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: credit_facilities trg_touch_credit_facilities; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_credit_facilities BEFORE UPDATE ON public.credit_facilities FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: orders trg_touch_orders; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_orders BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: sellers trg_touch_sellers; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_sellers BEFORE UPDATE ON public.sellers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: shipments trg_touch_shipments; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_shipments BEFORE UPDATE ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: staff_roles trg_touch_staff_roles; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_staff_roles BEFORE UPDATE ON public.staff_roles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: tickets trg_touch_tickets; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_tickets BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: users trg_touch_users; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_users BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: wallets trg_touch_wallets; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_wallets BEFORE UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: weight_disputes trg_touch_weight_disputes; Type: TRIGGER; Schema: public; Owner: mozo_admin
--

CREATE TRIGGER trg_touch_weight_disputes BEFORE UPDATE ON public.weight_disputes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: address_translations address_translations_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.address_translations
    ADD CONSTRAINT address_translations_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: address_translations address_translations_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.address_translations
    ADD CONSTRAINT address_translations_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: address_translations address_translations_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.address_translations
    ADD CONSTRAINT address_translations_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: blacklist blacklist_added_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.blacklist
    ADD CONSTRAINT blacklist_added_by_fkey FOREIGN KEY (added_by) REFERENCES public.users(id);


--
-- Name: cod_remittances cod_remittances_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.cod_remittances
    ADD CONSTRAINT cod_remittances_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: cod_remittances cod_remittances_settled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.cod_remittances
    ADD CONSTRAINT cod_remittances_settled_by_fkey FOREIGN KEY (settled_by) REFERENCES public.users(id);


--
-- Name: courier_credentials courier_credentials_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.courier_credentials
    ADD CONSTRAINT courier_credentials_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id) ON DELETE CASCADE;


--
-- Name: courier_serviceability courier_serviceability_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.courier_serviceability
    ADD CONSTRAINT courier_serviceability_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id) ON DELETE CASCADE;


--
-- Name: credit_facilities credit_facilities_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_facilities
    ADD CONSTRAINT credit_facilities_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: credit_facilities credit_facilities_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_facilities
    ADD CONSTRAINT credit_facilities_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: credit_transactions credit_transactions_credit_facility_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_transactions
    ADD CONSTRAINT credit_transactions_credit_facility_id_fkey FOREIGN KEY (credit_facility_id) REFERENCES public.credit_facilities(id) ON DELETE CASCADE;


--
-- Name: credit_transactions credit_transactions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_transactions
    ADD CONSTRAINT credit_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: credit_transactions credit_transactions_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.credit_transactions
    ADD CONSTRAINT credit_transactions_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: email_logs email_logs_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: email_logs email_logs_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id);


--
-- Name: email_logs email_logs_smtp_config_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_smtp_config_id_fkey FOREIGN KEY (smtp_config_id) REFERENCES public.smtp_configs(id);


--
-- Name: email_logs email_logs_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.email_templates(id);


--
-- Name: future_cod_requests future_cod_requests_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.future_cod_requests
    ADD CONSTRAINT future_cod_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: future_cod_requests future_cod_requests_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.future_cod_requests
    ADD CONSTRAINT future_cod_requests_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: label_courier_templates label_courier_templates_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.label_courier_templates
    ADD CONSTRAINT label_courier_templates_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: label_settings label_settings_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.label_settings
    ADD CONSTRAINT label_settings_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: margin_settings margin_settings_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.margin_settings
    ADD CONSTRAINT margin_settings_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id) ON DELETE CASCADE;


--
-- Name: margin_settings margin_settings_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.margin_settings
    ADD CONSTRAINT margin_settings_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: merchant_courier_access merchant_courier_access_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_courier_access
    ADD CONSTRAINT merchant_courier_access_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id) ON DELETE CASCADE;


--
-- Name: merchant_courier_access merchant_courier_access_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_courier_access
    ADD CONSTRAINT merchant_courier_access_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: merchant_risk_scores merchant_risk_scores_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.merchant_risk_scores
    ADD CONSTRAINT merchant_risk_scores_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: ndr_records ndr_records_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.ndr_records
    ADD CONSTRAINT ndr_records_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: orders orders_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id);


--
-- Name: orders orders_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: orders orders_warehouse_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_warehouse_id_fkey FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id);


--
-- Name: pickup_requests pickup_requests_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.pickup_requests
    ADD CONSTRAINT pickup_requests_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id);


--
-- Name: pickup_requests pickup_requests_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.pickup_requests
    ADD CONSTRAINT pickup_requests_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: pickup_requests pickup_requests_warehouse_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.pickup_requests
    ADD CONSTRAINT pickup_requests_warehouse_id_fkey FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id);


--
-- Name: rate_cards rate_cards_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.rate_cards
    ADD CONSTRAINT rate_cards_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id) ON DELETE CASCADE;


--
-- Name: rate_cards rate_cards_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.rate_cards
    ADD CONSTRAINT rate_cards_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id);


--
-- Name: referral_transactions referral_transactions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referral_transactions
    ADD CONSTRAINT referral_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: referral_transactions referral_transactions_referral_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referral_transactions
    ADD CONSTRAINT referral_transactions_referral_id_fkey FOREIGN KEY (referral_id) REFERENCES public.referrals(id);


--
-- Name: referrals referrals_referred_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_referred_id_fkey FOREIGN KEY (referred_id) REFERENCES public.sellers(id);


--
-- Name: referrals referrals_referrer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_referrer_id_fkey FOREIGN KEY (referrer_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: refresh_tokens refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: security_logs security_logs_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.security_logs
    ADD CONSTRAINT security_logs_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id);


--
-- Name: sellers sellers_account_manager_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.sellers
    ADD CONSTRAINT sellers_account_manager_id_fkey FOREIGN KEY (account_manager_id) REFERENCES public.users(id);


--
-- Name: sellers sellers_referred_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.sellers
    ADD CONSTRAINT sellers_referred_by_fkey FOREIGN KEY (referred_by) REFERENCES public.sellers(id);


--
-- Name: sellers sellers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.sellers
    ADD CONSTRAINT sellers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: shipments shipments_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id);


--
-- Name: shipments shipments_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: shipments shipments_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: shipments shipments_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store_integrations(id);


--
-- Name: staff_roles staff_roles_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: store_integrations store_integrations_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.store_integrations
    ADD CONSTRAINT store_integrations_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: store_sync_logs store_sync_logs_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.store_sync_logs
    ADD CONSTRAINT store_sync_logs_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id);


--
-- Name: store_sync_logs store_sync_logs_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.store_sync_logs
    ADD CONSTRAINT store_sync_logs_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store_integrations(id) ON DELETE CASCADE;


--
-- Name: tickets tickets_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: tickets tickets_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: tracking_events tracking_events_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.tracking_events
    ADD CONSTRAINT tracking_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: users users_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: wallet_transactions wallet_transactions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: wallet_transactions wallet_transactions_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE CASCADE;


--
-- Name: wallets wallets_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: warehouses warehouses_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.warehouses
    ADD CONSTRAINT warehouses_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: weight_dispute_events weight_dispute_events_dispute_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_dispute_events
    ADD CONSTRAINT weight_dispute_events_dispute_id_fkey FOREIGN KEY (dispute_id) REFERENCES public.weight_disputes(id) ON DELETE CASCADE;


--
-- Name: weight_disputes weight_disputes_courier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_disputes
    ADD CONSTRAINT weight_disputes_courier_id_fkey FOREIGN KEY (courier_id) REFERENCES public.couriers(id);


--
-- Name: weight_disputes weight_disputes_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_disputes
    ADD CONSTRAINT weight_disputes_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: weight_disputes weight_disputes_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_disputes
    ADD CONSTRAINT weight_disputes_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.users(id);


--
-- Name: weight_disputes weight_disputes_seller_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: mozo_admin
--

ALTER TABLE ONLY public.weight_disputes
    ADD CONSTRAINT weight_disputes_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.sellers(id) ON DELETE CASCADE;


--
-- Name: TABLE tenants; Type: ACL; Schema: public; Owner: abhiradadiya
--

GRANT ALL ON TABLE public.tenants TO mozo_admin;


--
-- PostgreSQL database dump complete
--

\unrestrict 5olzP3Tkj9klUXCpiBSOQDCIMIr9fWqNMsCQU4KuRkEcnSw7AxmcUw7eOcOgiAF

