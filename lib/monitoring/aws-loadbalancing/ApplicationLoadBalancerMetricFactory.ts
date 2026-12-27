import {
  HttpCodeElb,
  HttpCodeTarget,
  IApplicationLoadBalancer,
  IApplicationTargetGroup,
} from "aws-cdk-lib/aws-elasticloadbalancingv2";

import {
  ILoadBalancerMetricFactory,
  BaseLoadBalancerMetricFactoryProps,
} from "./LoadBalancerMetricFactory";
import {
  BaseMetricFactory,
  BaseMetricFactoryProps,
  getLatencyTypeLabel,
  getLatencyTypeStatistic,
  HealthyMetricColor,
  LatencyType,
  MetricFactory,
  MetricStatistic,
  MetricWithAlarmSupport,
  UnhealthyMetricColor,
} from "../../common";

/**
 * Props to create ApplicationLoadBalancerMetricFactory.
 */
export interface ApplicationLoadBalancerMetricFactoryProps
  extends BaseLoadBalancerMetricFactoryProps,
    BaseMetricFactoryProps {
  readonly applicationLoadBalancer: IApplicationLoadBalancer;
  readonly applicationTargetGroup: IApplicationTargetGroup;
}

/**
 * Metric factory to create metrics for application load-balanced service.
 */
export class ApplicationLoadBalancerMetricFactory
  extends BaseMetricFactory
  implements ILoadBalancerMetricFactory
{
  protected readonly applicationLoadBalancer: IApplicationLoadBalancer;
  protected readonly applicationTargetGroup: IApplicationTargetGroup;
  protected readonly invertStatisticsOfTaskCountEnabled: boolean;

  constructor(
    metricFactory: MetricFactory,
    props: ApplicationLoadBalancerMetricFactoryProps,
  ) {
    super(metricFactory, props);

    this.applicationLoadBalancer = props.applicationLoadBalancer;
    this.applicationTargetGroup = props.applicationTargetGroup;
    this.invertStatisticsOfTaskCountEnabled =
      props.invertStatisticsOfTaskCountEnabled ?? false;
  }

  metricHealthyTaskCount() {
    return this.metricFactory.adaptMetric(
      this.applicationTargetGroup.metrics.healthyHostCount({
        label: "Healthy Tasks",
        color: HealthyMetricColor,
        statistic: this.invertStatisticsOfTaskCountEnabled
          ? MetricStatistic.MAX
          : MetricStatistic.MIN,
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricUnhealthyTaskCount() {
    return this.metricFactory.adaptMetric(
      this.applicationTargetGroup.metrics.unhealthyHostCount({
        label: "Unhealthy Tasks",
        color: UnhealthyMetricColor,
        statistic: this.invertStatisticsOfTaskCountEnabled
          ? MetricStatistic.MIN
          : MetricStatistic.MAX,
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricHealthyTaskInPercent() {
    return this.metricFactory.createMetricMath(
      "(healthyTaskCount / (healthyTaskCount + unhealthyTaskCount)) * 100",
      {
        healthyTaskCount: this.metricHealthyTaskCount(),
        unhealthyTaskCount: this.metricUnhealthyTaskCount(),
      },
      "Healthy Task Percent (avg: ${AVG})",
    );
  }

  metricActiveConnectionCount() {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.activeConnectionCount({
        label: "Active",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricNewConnectionCount() {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.newConnectionCount({
        label: "New",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricProcessedBytesMin() {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.processedBytes({
        statistic: MetricStatistic.MIN,
        label: "Processed Bytes (min)",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricUnhealthyRoutingCount() {
    const unhealthyRoutingRequestCount = this.metricFactory.adaptMetric(
      this.applicationTargetGroup.metrics.custom(
        "UnhealthyRoutingRequestCount",
        {
          statistic: MetricStatistic.SUM,
          region: this.region,
          account: this.account,
        },
      ),
    );

    return this.metricFactory.createMetricMath(
      "FILL(unhealthyRoutingRequestCount, 0)",
      { unhealthyRoutingRequestCount },
      "Unhealthy routing (fail open)",
    );
  }

  /**
   * Requests routed to a target. Requests that the load balancer rejects before choosing a target are not included.
   */
  metricRequestCount(): MetricWithAlarmSupport {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.requestCount({
        statistic: MetricStatistic.SUM,
        label: "Requests",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Connections rejected because the load balancer reached its maximum number of connections.
   */
  metricRejectedConnectionCount(): MetricWithAlarmSupport {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.rejectedConnectionCount({
        statistic: MetricStatistic.SUM,
        label: "Rejected",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Responses with the given HTTP code generated by the load balancer.
   */
  metricHttpCodeElbCount(code: HttpCodeElb): MetricWithAlarmSupport {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.httpCodeElb(code, {
        statistic: MetricStatistic.SUM,
        label: this.httpCodeLabel(code),
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Responses with the given HTTP code generated by the targets.
   */
  metricHttpCodeTargetCount(code: HttpCodeTarget): MetricWithAlarmSupport {
    return this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.httpCodeTarget(code, {
        statistic: MetricStatistic.SUM,
        label: this.httpCodeLabel(code),
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Same as `metricHttpCodeTargetCount`, as a percentage of `metricRequestCount` (5 means 5%).
   * Only target codes have a rate, because target responses are all counted in `RequestCount`.
   * A period with requests and no such responses shows 0; a period with no requests has no datapoint.
   */
  metricHttpCodeTargetRateInPercent(
    code: HttpCodeTarget,
  ): MetricWithAlarmSupport {
    // unique per code, because a graph cannot reuse an ID for different metrics
    const id = code.toLowerCase();

    return this.metricFactory.createMetricMath(
      `FILL(${id}, 0) / requests * 100`,
      {
        [id]: this.metricHttpCodeTargetCount(code),
        requests: this.metricRequestCount(),
      },
      `${this.httpCodeLabel(code)} (%)`,
    );
  }

  /**
   * `TargetResponseTime` for the given latency type, converted from seconds to milliseconds.
   * The time from when the request leaves the load balancer until the target starts to send the response headers.
   */
  metricTargetResponseTimeInMillis(
    latencyType: LatencyType,
  ): MetricWithAlarmSupport {
    const label = getLatencyTypeLabel(latencyType);
    // unique per latency type, because a graph cannot reuse an ID for different metrics
    const id = `targetResponseTime${latencyType.replace(/\W/g, "_")}`;
    const targetResponseTime = this.metricFactory.adaptMetric(
      this.applicationLoadBalancer.metrics.targetResponseTime({
        statistic: getLatencyTypeStatistic(latencyType),
        label,
        region: this.region,
        account: this.account,
      }),
    );

    // need to convert seconds to millis
    return this.metricFactory.createMetricMath(
      `${id} * 1000`,
      { [id]: targetResponseTime },
      label,
    );
  }

  /**
   * For example, "HTTPCode_ELB_5XX_Count" becomes "ELB 5XX".
   */
  private httpCodeLabel(code: string): string {
    return code.replace(/^HTTPCode_|_Count$/g, "").replace(/_/g, " ");
  }
}
