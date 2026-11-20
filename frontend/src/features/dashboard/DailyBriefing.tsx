import { useEffect, useState } from "react";

import {
  ClipboardCheck,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  HeartPulse,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from "lucide-react";

import "./DailyBriefing.css";

const WEATHER_LOCATION = {
  name: "Hải Phòng",
  latitude: 20.843584,
  longitude: 106.67004,
};

const HEALTH_REMINDER_MIN_DELAY = 30 * 60 * 1000;
const HEALTH_REMINDER_MAX_DELAY = 60 * 60 * 1000;

const healthReminders = [
  "Uống một cốc nước và thư giãn trong giây lát.",
  "Rời mắt khỏi màn hình, nhìn ra xa khoảng 20 giây.",
  "Đứng dậy, đi lại nhẹ nhàng để cơ thể được vận động.",
  "Thả lỏng vai và cổ sau một lúc ngồi làm việc.",
  "Hít thở chậm, sâu vài nhịp để lấy lại sự tập trung.",
  "Chớp mắt và thư giãn mắt trước khi quay lại màn hình.",
  "Kiểm tra tư thế: lưng thẳng, vai thả lỏng, bàn chân đặt vững.",
  "Duỗi nhẹ bàn tay và cổ tay sau thời gian thao tác liên tục.",
  "Nghỉ ngắn một chút rồi tiếp tục công việc thật thoải mái.",
  "Bổ sung nước và dành vài phút đi lại quanh khu vực làm việc.",
];

interface WeatherCurrent {
  time: string;
  temperature_2m: number;
  relative_humidity_2m: number;
  apparent_temperature: number;
  is_day: number;
  weather_code: number;
  wind_speed_10m: number;
}

interface WeatherDaily {
  time: string[];
  weather_code: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max: number[];
}

interface WeatherHourly {
  time: string[];
  temperature_2m: number[];
  relative_humidity_2m: number[];
  precipitation_probability: number[];
  weather_code: number[];
  wind_speed_10m: number[];
}

interface WeatherForecast {
  current: WeatherCurrent;
  daily: WeatherDaily;
  hourly: WeatherHourly;
}

interface WeatherState {
  data: WeatherForecast | null;
  loading: boolean;
  error: string | null;
}

function getWeatherDescription(code: number): string {
  if (code === 0) return "Trời quang";
  if (code === 1) return "Ít mây";
  if (code === 2) return "Mây rải rác";
  if (code === 3) return "Nhiều mây";
  if (code === 45 || code === 48) return "Có sương mù";
  if (code >= 51 && code <= 57) return "Mưa phùn";
  if (code >= 61 && code <= 67) return "Có mưa";
  if (code >= 71 && code <= 77) return "Có tuyết";
  if (code >= 80 && code <= 82) return "Mưa rào";
  if (code === 85 || code === 86) return "Mưa tuyết";
  if (code === 95) return "Có dông";
  if (code === 96 || code === 99) return "Dông, mưa đá";
  return "Chưa có mô tả";
}

function WeatherIcon({
  code,
  isDay = true,
  size = 22,
}: {
  code: number;
  isDay?: boolean;
  size?: number;
}) {
  if (code === 0) return <Sun size={size} strokeWidth={1.7} />;
  if (code <= 2) {
    return isDay ? (
      <CloudSun size={size} strokeWidth={1.7} />
    ) : (
      <Cloud size={size} strokeWidth={1.7} />
    );
  }
  if (code === 3 || (code >= 45 && code <= 48)) {
    return <Cloud size={size} strokeWidth={1.7} />;
  }
  if (code >= 95) {
    return <CloudLightning size={size} strokeWidth={1.7} />;
  }
  if ((code >= 51 && code <= 82) || code === 85 || code === 86) {
    return <CloudRain size={size} strokeWidth={1.7} />;
  }
  return <Cloud size={size} strokeWidth={1.7} />;
}

function formatForecastDay(date: string, index: number): string {
  if (index === 0) return "Hôm nay";

  return new Intl.DateTimeFormat("vi-VN", {
    weekday: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(`${date}T12:00:00+07:00`));
}

function formatForecastHour(time: string, index: number): string {
  return index === 0 ? "Bây giờ" : time.slice(11, 16);
}

function shuffleReminderIndexes(previousLastIndex?: number): number[] {
  const indexes = healthReminders.map((_, index) => index);

  for (let index = indexes.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [indexes[index], indexes[swapIndex]] = [
      indexes[swapIndex],
      indexes[index],
    ];
  }

  if (indexes[0] === previousLastIndex) {
    [indexes[0], indexes[1]] = [indexes[1], indexes[0]];
  }

  return indexes;
}

function useWeatherForecast() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [weather, setWeather] = useState<WeatherState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadForecast = async () => {
      setWeather((previous) => ({
        ...previous,
        loading: true,
        error: null,
      }));

      const params = new URLSearchParams({
        latitude: String(WEATHER_LOCATION.latitude),
        longitude: String(WEATHER_LOCATION.longitude),
        current:
          "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m",
        hourly:
          "temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m",
        daily:
          "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        timezone: "Asia/Ho_Chi_Minh",
        forecast_days: "7",
      });

      try {
        const response = await fetch(
          `https://api.open-meteo.com/v1/forecast?${params}`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error(`Weather service returned ${response.status}.`);
        }

        const data = (await response.json()) as WeatherForecast;
        if (
          !data.current ||
          !data.hourly?.time?.length ||
          data.hourly.time.length < 24 ||
          data.hourly.time.length !== data.hourly.temperature_2m.length ||
          data.hourly.time.length !== data.hourly.relative_humidity_2m.length ||
          data.hourly.time.length !==
            data.hourly.precipitation_probability.length ||
          data.hourly.time.length !== data.hourly.weather_code.length ||
          data.hourly.time.length !== data.hourly.wind_speed_10m.length ||
          !data.daily?.time?.length ||
          data.daily.time.length !== data.daily.weather_code.length ||
          data.daily.time.length !== data.daily.temperature_2m_max.length ||
          data.daily.time.length !== data.daily.temperature_2m_min.length ||
          data.daily.time.length !==
            data.daily.precipitation_probability_max.length
        ) {
          throw new Error("Weather service returned an incomplete forecast.");
        }

        if (active) {
          setWeather({ data, loading: false, error: null });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!active) return;

        console.error("Unable to load the Hải Phòng weather forecast.", error);
        setWeather((previous) => ({
          ...previous,
          loading: false,
          error: "Chưa thể tải dự báo thời tiết. Vui lòng thử lại.",
        }));
      }
    };

    void loadForecast();
    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshKey]);

  return {
    weather,
    refreshWeather: () => setRefreshKey((key) => key + 1),
  };
}

function WeatherCard({
  weather,
  onRefresh,
}: {
  weather: WeatherState;
  onRefresh: () => void;
}) {
  const current = weather.data?.current;
  const daily = weather.data?.daily;
  const hourly = weather.data?.hourly;
  const startHourIndex = hourly && current
    ? Math.max(
        0,
        hourly.time.findIndex((time) => time > current.time) - 1,
      )
    : 0;
  const forecastHours = hourly
    ? hourly.time.slice(startHourIndex, startHourIndex + 24)
    : [];

  return (
    <section className="daily-weather-card" aria-labelledby="daily-weather-title">
      <div className="daily-briefing-heading">
        <div>
          <div className="daily-briefing-title-row">
            <h2 id="daily-weather-title">Thời tiết hôm nay</h2>
            <span className="weather-location">
              <MapPin size={13} />
              {WEATHER_LOCATION.name}
            </span>
          </div>
          <p>
            {current
              ? `Cập nhật lúc ${current.time.slice(11, 16)}`
              : "Dự báo từng giờ trong ngày"}
          </p>
        </div>

        <button
          type="button"
          className="weather-refresh-button"
          onClick={onRefresh}
          disabled={weather.loading}
          aria-label="Làm mới dự báo thời tiết"
          title="Làm mới dự báo"
        >
          <RefreshCw
            size={16}
            className={weather.loading ? "refresh-spinning" : ""}
          />
        </button>
      </div>

      {weather.loading && !weather.data ? (
        <div className="weather-state" role="status">
          <RefreshCw size={21} className="refresh-spinning" />
          <span>Đang tải dự báo cho Hải Phòng...</span>
        </div>
      ) : weather.error && !weather.data ? (
        <div className="weather-state weather-error" role="alert">
          <span>{weather.error}</span>
          <button type="button" onClick={onRefresh}>Thử lại</button>
        </div>
      ) : current && daily && hourly ? (
        <>
          <div className="weather-current">
            <div className="weather-current-main">
              <WeatherIcon
                code={current.weather_code}
                isDay={current.is_day === 1}
                size={42}
              />
              <div>
                <strong>{Math.round(current.temperature_2m)}°</strong>
                <span>
                  {getWeatherDescription(current.weather_code)} · cảm giác như{" "}
                  {Math.round(current.apparent_temperature)}°
                </span>
              </div>
            </div>

            <div className="weather-current-details">
              <div>
                <Droplets size={15} />
                <span>Độ ẩm</span>
                <strong>{current.relative_humidity_2m}%</strong>
              </div>
              <div>
                <Wind size={15} />
                <span>Gió</span>
                <strong>{Math.round(current.wind_speed_10m)} km/h</strong>
              </div>
            </div>
          </div>

          <div className="hourly-forecast-section">
            <div className="hourly-forecast-heading">
              <h3>Thời tiết 24 giờ tới</h3>
              <span>Cuộn ngang để xem các giờ tiếp theo</span>
            </div>

            <div className="hourly-forecast-scroll">
              <div className="hourly-forecast-list">
                {forecastHours.map((time, index) => {
                  const hourIndex = startHourIndex + index;
                  const precipitation =
                    hourly.precipitation_probability[hourIndex] ?? 0;
                  const temperature = Math.round(
                    hourly.temperature_2m[hourIndex],
                  );
                  const hour = Number(time.slice(11, 13));

                  return (
                    <article
                      className="hourly-forecast-hour"
                      key={time}
                      title={`${getWeatherDescription(hourly.weather_code[hourIndex])}, ${temperature}°, mưa ${precipitation}%, độ ẩm ${hourly.relative_humidity_2m[hourIndex]}%, gió ${Math.round(hourly.wind_speed_10m[hourIndex])} km/h`}
                    >
                      <span className="hourly-forecast-time">
                        {formatForecastHour(time, index)}
                      </span>
                      <WeatherIcon
                        code={hourly.weather_code[hourIndex]}
                        isDay={hour >= 6 && hour < 18}
                        size={20}
                      />
                      <strong>{temperature}°</strong>
                      <span className="hourly-precipitation">
                        <Droplets size={11} />
                        {precipitation}%
                      </span>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>

          {daily.precipitation_probability_max[0] >= 60 && (
            <div className="weather-tip">
              <CloudRain size={15} />
              <span>
                Khả năng mưa hôm nay cao, bạn nhớ chuẩn bị áo mưa khi ra ngoài.
              </span>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

function WeeklyForecastCard({
  weather,
}: {
  weather: WeatherState;
}) {
  const daily = weather.data?.daily;

  return (
    <section
      className="weekly-forecast-section"
      aria-labelledby="weekly-forecast-title"
    >
      <div className="weekly-forecast-header">
        <div>
          <h2 id="weekly-forecast-title">Dự báo 7 ngày</h2>
          <p>Thời tiết tại {WEATHER_LOCATION.name}</p>
        </div>
        <span className="weekly-forecast-source">Open-Meteo</span>
      </div>

      {daily ? (
        <div className="daily-forecast-scroll">
          <div className="daily-forecast-list">
            {daily.time.map((date, index) => (
              <article className="daily-forecast-day" key={date}>
                <span className="forecast-day-name">
                  {formatForecastDay(date, index)}
                </span>
                <WeatherIcon code={daily.weather_code[index]} size={20} />
                <span className="forecast-rain">
                  <Droplets size={11} />
                  {daily.precipitation_probability_max[index] ?? 0}%
                </span>
                <span className="forecast-temperatures">
                  <strong>
                    {Math.round(daily.temperature_2m_max[index])}°
                  </strong>
                  <span>{Math.round(daily.temperature_2m_min[index])}°</span>
                </span>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="weekly-forecast-state" role="status">
          {weather.loading
            ? "Đang tải dự báo..."
            : weather.error || "Dự báo 7 ngày hiện chưa khả dụng."}
        </div>
      )}
    </section>
  );
}

function HealthReminderCard() {
  const [rotation, setRotation] = useState(() => ({
    indexes: shuffleReminderIndexes(),
    position: 0,
    sequence: 0,
  }));
  const reminder = healthReminders[rotation.indexes[rotation.position]];

  useEffect(() => {
    const delay =
      HEALTH_REMINDER_MIN_DELAY +
      Math.random() *
        (HEALTH_REMINDER_MAX_DELAY - HEALTH_REMINDER_MIN_DELAY);
    const timer = window.setTimeout(() => {
      setRotation((current) => {
        const nextPosition = current.position + 1;
        if (nextPosition < current.indexes.length) {
          return {
            ...current,
            position: nextPosition,
            sequence: current.sequence + 1,
          };
        }

        return {
          indexes: shuffleReminderIndexes(current.indexes.at(-1)),
          position: 0,
          sequence: current.sequence + 1,
        };
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [rotation]);

  return (
    <section
      className="dashboard-panel-section"
      aria-labelledby="health-reminder-title"
    >
      <div className="info-card-heading">
        <span className="info-card-icon health-icon">
          <HeartPulse size={17} />
        </span>
        <div>
          <h2 id="health-reminder-title">Nhắc nhở sức khỏe</h2>
          <p>Những gợi ý nhỏ cho ngày làm việc</p>
        </div>
      </div>

      <div className="health-reminder-message" role="status" aria-live="polite">
        <p key={rotation.sequence}>{reminder}</p>
      </div>

      <div className="health-reminder-footer">
        <span>
          Gợi ý
        </span>
        <span>Điều gì sẽ xáy ra tiếp theo?</span>
      </div>
    </section>
  );
}

function InventoryTipCard() {
  return (
    <section
      className="dashboard-panel-section"
      aria-labelledby="inventory-tip-title"
    >
      <div className="info-card-heading">
        <span className="info-card-icon inventory-icon">
          <ClipboardCheck size={17} />
        </span>
        <div>
          <h2 id="inventory-tip-title">Gợi ý nghiệp vụ</h2>
          <p>Một bước kiểm tra hữu ích</p>
        </div>
      </div>

      <div className="inventory-tip-content">
        <strong>Đối chiếu trước khi xác nhận</strong>
        <p>
          Kiểm tra mã vật phẩm và số lượng thực tế trên phiếu nhập hoặc xuất để
          hạn chế sai lệch tồn kho.
        </p>
      </div>
    </section>
  );
}

export default function DailyBriefing() {
  const { weather, refreshWeather } = useWeatherForecast();

  return (
    <section className="dashboard-briefing" aria-label="Thông tin trong ngày">
      <WeatherCard weather={weather} onRefresh={refreshWeather} />
      <div className="dashboard-right-panel">
        <WeeklyForecastCard weather={weather} />
        <HealthReminderCard />
        <InventoryTipCard />
      </div>
    </section>
  );
}
