# Muscle development

Stats has an interactive front/back map and a keyboard-accessible value list. The
visualization preference is saved alongside existing settings; the date filter and
open profile are local UI state. In the strength view, separate colors show improvement and decline at a shared
magnitude scale. Neutral steady and dashed insufficient-data indicators are separate;
exact signed values also appear in the muscle labels and profiles.

Training volume reads completed working sets through the shared muscle intelligence
index. Direct volume and weighted secondary credit are shown separately. Relative
volume compares against the personalized completed-week baseline preceding the
selected reporting window. Estimated fatigue is evaluated as of that period's end
and includes resolved historical training before the shown window. A stamped
workout bodyweight takes precedence. Without one, the dashboard uses the most
recent valid profile weigh-in on or before the selected end date; if there is none,
the fatigue engine keeps its existing fallback.

Performance is not a direct measure of muscle growth. For each exercise, the app
uses the existing configured estimated 1RM formula and dumbbell loading convention
and keeps the highest comparable estimate per recorded day. It skips incompatible
or unweighted rows rather than treating them as zero. A minimum of three observed
days is required. The early and late medians use up to three dates each, with
changes capped to ±35% before aggregation. Each normalized exercise change receives
a weight proportional to its muscle contribution and its recorded-day count
(capped at eight). Dated chart marks only represent exercises observed on that day;
days with different lift combinations are not directly comparable. No missing
observations are imputed. Exercise-level supporting estimates and day counts are
included to aid interpretation.

The dashboard suggests familiar, equipment-compatible exercises for the selected
muscle. When an eligible workout is in progress, the action opens the existing
exercise configuration screen on that workout, where nothing is added until
confirmed. It does not write to a plan or routine. The dashboard does not change
health data, cloud storage, authentication, or the workout history schema.
