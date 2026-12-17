import "@typespec/http";

using TypeSpec.Http;

@service(#{
  title: "Call Calendar API",
})
@route("/api")
namespace CallCalendar {
  model HealthStatus {
    status: string;
  }

  @route("/health")
  @get
  op health(): HealthStatus;

  /** Тип встречи — формат звонка, который Владелец предлагает Гостям. */
  model MeetingType {
    id: int32;
    title: string;
    description: string | null;
    durationMinutes: int32;
  }

  model CreateMeetingType {
    @minLength(1)
    @maxLength(100)
    title: string;

    @maxLength(500)
    description?: string;

    @minValue(5)
    @maxValue(540)
    durationMinutes: int32;
  }

  /** Единая модель ошибки: человекочитаемое сообщение. */
  @error
  model ValidationError {
    @statusCode statusCode: 422;
    message: string;
  }

  model MeetingTypeCreated {
    @statusCode statusCode: 201;
    ...MeetingType;
  }

  @route("/meeting-types")
  @post
  op createMeetingType(@body body: CreateMeetingType): MeetingTypeCreated | ValidationError;

  @route("/meeting-types")
  @get
  op listMeetingTypes(): MeetingType[];

  /** Тип встречи не найден. */
  @error
  model NotFoundError {
    @statusCode statusCode: 404;
    message: string;
  }

  /** Тип встречи внутри Встречи: данные, нужные Гостю и Владельцу. */
  model MeetingTypeBrief {
    id: int32;
    title: string;
    durationMinutes: int32;
  }

  /** Единая модель Встречи: подтверждение Гостя и список Владельца. `end` вычисляет сервер. */
  model Meeting {
    id: int32;
    meetingType: MeetingTypeBrief;
    start: utcDateTime;
    end: utcDateTime;
    guestName: string;
    guestEmail: string;

    /** Тема Встречи от Гостя; null, если тема не указана. */
    topic: string | null;
  }

  /** Тело создания Встречи. Длительность и `end` сервер берёт из Типа встречи, а не из запроса. */
  model CreateMeeting {
    meetingTypeId: int32;

    /** Полная ISO 8601 UTC-метка начала. */
    start: utcDateTime;

    @minLength(1)
    @maxLength(100)
    guestName: string;

    @minLength(3)
    @maxLength(254)
    guestEmail: string;

    /** Необязательная тема Встречи: одна строка до 200 символов. */
    @maxLength(200)
    topic?: string;
  }

  /** 400 — неразобранный запрос. */
  @error
  model InvalidJsonError {
    @statusCode statusCode: 400;
    message: string;
  }

  /** 404 — несуществующий Тип встречи. */
  @error
  model MeetingTypeNotFound {
    @statusCode statusCode: 404;
    message: string;
  }

  /** 409 — занятый интервал. */
  @error
  model BusyIntervalError {
    @statusCode statusCode: 409;
    message: string;
  }

  model MeetingCreated {
    @statusCode statusCode: 201;
    ...Meeting;
  }

  /** Свободные Слоты на дату: времена начала Встречи, полные ISO 8601 UTC-метки. */
  model MeetingTypeSlots {
    slots: string[];
  }

  /** Свободные Слоты — подчинённый ресурс Типа встречи; день — календарная дата YYYY-MM-DD. */
  @route("/meeting-types/{id}/slots")
  @get
  op listMeetingTypeSlots(
    @path id: int32,
    @query date: plainDate
  ): MeetingTypeSlots | NotFoundError | ValidationError;

  @route("/meetings")
  @post
  op createMeeting(
    @body body: CreateMeeting
  ): MeetingCreated | InvalidJsonError | MeetingTypeNotFound | BusyIntervalError | ValidationError;

  /** Предстоящие Встречи всех Типов: не начались на момент запроса, по возрастанию старта. */
  @route("/meetings")
  @get
  op listMeetings(): Meeting[];
}
