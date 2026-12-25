# Database Design Baseline

Phase 0 records the logical contract only. No database or production credentials are configured and no migrations are created yet. PostgreSQL implementation and RLS begin in Phase 2; booking tables belong to Phase 3.

## Booking-to-session relationship

```mermaid
erDiagram
    CUSTOMER ||--o{ BOOKING : places
    BOOKING ||--|{ BOOKING_SESSION : contains
    BOOKING_SESSION ||--o{ BOOKING_MENU_ITEM : has
    BOOKING ||--o{ MONEY_MOVEMENT : receives
    BOOKING ||--o{ BOOKING_STAFF : assigns
    BOOKING ||--o{ QUOTE_VERSION : snapshots
    BOOKING ||--o{ EXPENSE_ALLOCATION : receives
    BOOKING_SESSION ||--o{ EXPENSE_ALLOCATION : matches

    CUSTOMER {
        uuid id PK
        text customer_code UK
        text name
        text normalized_mobile
    }
    BOOKING {
        uuid id PK
        uuid customer_id FK
        text booking_code UK
        text booking_type
        text default_venue
        numeric shared_vehicle_charge
        numeric shared_discount
        text status
        int revision
    }
    BOOKING_SESSION {
        uuid id PK
        uuid booking_id FK
        date service_date
        timestamptz starts_at
        timestamptz ends_at
        text meal_type
        text pricing_mode
        int expected_plates
        int billable_plates
        int served_plates
        numeric rate
        numeric fixed_fee
        numeric agreed_total_snapshot
        text completion_status
    }
    BOOKING_MENU_ITEM {
        uuid id PK
        uuid booking_session_id FK
        text item_name
    }
    MONEY_MOVEMENT {
        uuid id PK
        uuid booking_id FK
        text movement_type
        numeric amount
        date transaction_date
        uuid request_id UK
    }
    BOOKING_STAFF {
        uuid id PK
        uuid booking_id FK
        date work_date
        numeric agreed_salary
    }
    QUOTE_VERSION {
        uuid id PK
        uuid booking_id FK
        int revision
        jsonb calculation_snapshot
    }
    EXPENSE_ALLOCATION {
        uuid id PK
        uuid booking_id FK
        uuid booking_session_id FK
        numeric amount
    }
```

Booking owns customer identity, default venue and shared charges. Each session independently owns schedule, menu, plate counts, pricing and completion. Session-specific fields must not be copied to booking. Payments are booking-level ledger movements; a shared advance is not divided across sessions. All INR amounts are PostgreSQL `NUMERIC(16,2)`; APIs use decimal strings. The planned schema must validate that any allocated session belongs to the referenced booking.
