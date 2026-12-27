import { MetricOptions } from "aws-cdk-lib/aws-cloudwatch";
import { IFunction } from "aws-cdk-lib/aws-lambda";

import { lambdaFunctionMetricOptions } from "./LambdaFunctionMetricOptions";
import {
  BaseMetricFactory,
  BaseMetricFactoryProps,
  LatencyType,
  MetricFactory,
  MetricStatistic,
  RateComputationMethod,
  getLatencyTypeLabel,
  getLatencyTypeStatistic,
} from "../../common";

export interface LambdaFunctionMetricFactoryProps
  extends BaseMetricFactoryProps {
  readonly lambdaFunction: IFunction;
  /**
   * @default - true
   */
  readonly fillTpsWithZeroes?: boolean;
  /**
   * @default - average
   */
  readonly rateComputationMethod?: RateComputationMethod;
  /**
   * Generate dashboard charts for Lambda Insights metrics.
   *
   * To enable Lambda Insights on your Lambda function, see
   * https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Lambda-Insights-Getting-Started-clouddevelopmentkit.html
   *
   * @default - false
   */
  readonly lambdaInsightsEnabled?: boolean;
}

export class LambdaFunctionMetricFactory extends BaseMetricFactory {
  protected readonly lambdaFunction: IFunction;
  protected readonly fillTpsWithZeroes: boolean;
  protected readonly rateComputationMethod: RateComputationMethod;
  private readonly functionMetricOptions: MetricOptions;

  constructor(
    metricFactory: MetricFactory,
    props: LambdaFunctionMetricFactoryProps,
  ) {
    super(metricFactory, props);

    this.lambdaFunction = props.lambdaFunction;
    this.functionMetricOptions = lambdaFunctionMetricOptions(
      props.lambdaFunction,
    );
    this.fillTpsWithZeroes = props.fillTpsWithZeroes ?? true;
    this.rateComputationMethod =
      props.rateComputationMethod ?? RateComputationMethod.AVERAGE;
  }

  /**
   * @deprecated Use {@link metricInvocationRate} instead.
   */
  metricTps() {
    return this.metricInvocationRate(RateComputationMethod.PER_SECOND);
  }

  metricInvocationRate(rateComputationMethod?: RateComputationMethod) {
    return this.metricFactory.toRate(
      this.metricInvocationCount(),
      rateComputationMethod ?? this.rateComputationMethod,
      false,
      "requests",
      this.fillTpsWithZeroes,
    );
  }

  metricInvocationCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricInvocations({
        label: "Invocations",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  metricThrottlesCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricThrottles({
        label: "Throttles",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  metricThrottlesRate() {
    return this.metricFactory.toRate(
      this.metricThrottlesCount(),
      this.rateComputationMethod,
      false,
      "throttles",
    );
  }

  metricFaultCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricErrors({
        label: "Faults",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  metricFaultRate() {
    return this.metricFactory.toRate(
      this.metricFaultCount(),
      this.rateComputationMethod,
      false,
      "faults",
    );
  }

  metricLatencyInMillis(latencyType: LatencyType) {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricDuration({
        statistic: getLatencyTypeStatistic(latencyType),
        label: getLatencyTypeLabel(latencyType),
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  /**
   * @deprecated Use {@link metricLatencyInMillis} instead.
   */
  metricLatencyP99InMillis() {
    return this.metricLatencyInMillis(LatencyType.P99);
  }

  /**
   * @deprecated Use {@link metricLatencyInMillis} instead.
   */
  metricLatencyP90InMillis() {
    return this.metricLatencyInMillis(LatencyType.P90);
  }

  /**
   * @deprecated Use {@link metricLatencyInMillis} instead.
   */
  metricLatencyP50InMillis() {
    return this.metricLatencyInMillis(LatencyType.P50);
  }

  metricConcurrentExecutions() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("ConcurrentExecutions", {
        statistic: MetricStatistic.MAX,
        label: "Concurrent",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  metricProvisionedConcurrencySpilloverInvocations() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("ProvisionedConcurrencySpilloverInvocations", {
        statistic: MetricStatistic.SUM,
        label: "Provisioned Concurrency Spillovers",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  metricProvisionedConcurrencySpilloverRate() {
    return this.metricFactory.toRate(
      this.metricProvisionedConcurrencySpilloverInvocations(),
      this.rateComputationMethod,
      false,
      "pcsi",
    );
  }

  metricMaxIteratorAgeInMillis() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("IteratorAge", {
        statistic: MetricStatistic.MAX,
        label: "Iterator Age",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  metricMaxOffsetLagInNumberOfRecords() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("OffsetLag", {
        statistic: MetricStatistic.MAX,
        label: "Offset Lag",
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }
}
