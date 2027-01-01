import { Stack, Token, TokenComparison } from "aws-cdk-lib";
import {
  GraphWidget,
  HorizontalAnnotation,
  IWidget,
  LogQueryWidget,
} from "aws-cdk-lib/aws-cloudwatch";
import { IFilterPattern, LogGroup, MetricFilter } from "aws-cdk-lib/aws-logs";

import {
  CloudWatchLogsMetricFactory,
  CloudWatchLogsMetricFactoryProps,
} from "./CloudWatchLogsMetricFactory";
import {
  AlarmFactory,
  BaseMonitoringProps,
  CountAxisFromZero,
  DefaultGraphWidgetHeight,
  DefaultLogWidgetHeight,
  DefaultSummaryWidgetHeight,
  FullWidth,
  HalfWidth,
  MaxUsageCountThreshold,
  MetricWithAlarmSupport,
  MinUsageCountThreshold,
  Monitoring,
  MonitoringScope,
  QuarterWidth,
  ThreeQuartersWidth,
  UsageAlarmFactory,
} from "../../common";
import {
  MonitoringHeaderWidget,
  MonitoringNamingStrategy,
} from "../../dashboard";

const DefaultLimit = 10;

export interface LogMetricFilterProps {
  /**
   * Filter pattern of the metric filter.
   *
   * Create it with `FilterPattern`, for example `FilterPattern.anyTerm("ERROR", "FATAL")`,
   * or `FilterPattern.literal()` for a raw metric filter pattern.
   * This is not the syntax of `pattern` of the log monitoring, which is a Logs Insights regular expression.
   *
   * @see https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/FilterAndPatternSyntax.html
   */
  readonly filterPattern: IFilterPattern;

  /**
   * Namespace of the metric that the metric filter publishes.
   *
   * @default - the metric factory default namespace (fails if neither is set)
   */
  readonly namespace?: string;

  /**
   * Name of the metric that the metric filter publishes.
   *
   * The metric has no dimensions, so `namespace` and `metricName` are its whole identity.
   * Two metric filters with the same namespace and metric name in one account and Region add into
   * one metric, also across stacks, so give each stage its own name.
   */
  readonly metricName: string;
}

export interface LogMonitoringProps
  extends BaseMonitoringProps,
    CloudWatchLogsMetricFactoryProps {
  /**
   * Widget title
   *
   * @default - auto-generated title based on the pattern and limit
   */
  readonly title?: string;

  /**
   * Pattern to filter `@message` field, e.g. "ERROR".
   *
   * It only filters the Logs Insights query shown on the dashboard.
   */
  readonly pattern?: string;

  /**
   * Filter expressions to add.
   * @example
   * filterExpressions = [`level = "ERROR"`]
   * // will be appended to the query as
   * | filter level = "ERROR"
   * @see https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Filter.html
   */
  readonly filterExpressions?: string[];

  /**
   * Maximum number of log messages to search for.
   *
   * @default - 10
   */
  readonly limit?: number;

  /**
   * Alarms on `IncomingLogEvents`, which counts all events in the log group regardless of `pattern`.
   *
   * To alarm on matching log events, use `metricFilter` and `addMaxMatchedLogsAlarm`.
   */
  readonly addMinIncomingLogsAlarm?: Record<string, MinUsageCountThreshold>;

  /**
   * Alarms on `IncomingLogEvents`, which counts all events in the log group regardless of `pattern`.
   *
   * To alarm on matching log events, use `metricFilter` and `addMaxMatchedLogsAlarm`.
   */
  readonly addMaxIncomingLogsAlarm?: Record<string, MaxUsageCountThreshold>;

  /**
   * Creates a metric filter on the log group that counts the log events matching its filter pattern.
   *
   * The count (metric value 1, default value 0, statistic SUM) is shown on the dashboard.
   * The metric filter is created in the stack of the monitoring scope, so the log group must exist
   * in the account and region of that stack when the stack deploys. A log group that a service
   * creates on first use, such as the log group of a Lambda function on its first invocation, may
   * not exist yet: create the log group in CDK and pass `logGroupName` from that construct.
   * A `region` or `account` that is known to differ from that stack is rejected.
   *
   * @default - no metric filter is created
   */
  readonly metricFilter?: LogMetricFilterProps;

  /**
   * Alarms on the number of log events per period that match the metric filter.
   *
   * Requires `metricFilter`.
   */
  readonly addMaxMatchedLogsAlarm?: Record<string, MaxUsageCountThreshold>;
}

/**
 * Monitors a CloudWatch log group for various patterns.
 */
export class LogMonitoring extends Monitoring {
  readonly logGroupName: string;
  readonly logGroupUrl?: string;

  readonly title?: string;

  readonly pattern?: string;
  readonly filterExpressions?: string[];
  readonly limit: number;

  readonly alarmFactory: AlarmFactory;
  readonly usageAlarmFactory: UsageAlarmFactory;
  readonly incomingLogEventsMetric: MetricWithAlarmSupport;
  readonly matchedLogEventsMetric?: MetricWithAlarmSupport;

  readonly usageAnnotations: HorizontalAnnotation[];
  readonly matchedLogsAnnotations: HorizontalAnnotation[];

  constructor(scope: MonitoringScope, props: LogMonitoringProps) {
    super(scope);

    if (props.addMaxMatchedLogsAlarm && !props.metricFilter) {
      throw new Error(
        "metricFilter must be set when addMaxMatchedLogsAlarm is set",
      );
    }

    this.logGroupName = props.logGroupName;
    this.logGroupUrl = scope
      .createAwsConsoleUrlFactory()
      .getCloudWatchLogGroupUrl(props.logGroupName);

    this.title = props.title;

    this.pattern = props.pattern;
    this.filterExpressions = props.filterExpressions;
    this.limit = props.limit ?? DefaultLimit;

    const namingStrategy = new MonitoringNamingStrategy({
      ...props,
      fallbackConstructName: this.logGroupName,
    });
    const alarmFriendlyName = namingStrategy.resolveAlarmFriendlyName();
    this.alarmFactory = this.createAlarmFactory(alarmFriendlyName);
    this.usageAlarmFactory = new UsageAlarmFactory(this.alarmFactory);

    this.usageAnnotations = [];
    this.matchedLogsAnnotations = [];

    const metricFactory = new CloudWatchLogsMetricFactory(
      scope.createMetricFactory(),
      props,
    );
    this.incomingLogEventsMetric = metricFactory.metricIncomingLogEvents();

    for (const disambiguator in props.addMinIncomingLogsAlarm) {
      const alarmProps = props.addMinIncomingLogsAlarm[disambiguator];
      const createdAlarm = this.usageAlarmFactory.addMinUsageCountAlarm(
        this.incomingLogEventsMetric,
        alarmProps,
        disambiguator,
      );
      this.usageAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    for (const disambiguator in props.addMaxIncomingLogsAlarm) {
      const alarmProps = props.addMaxIncomingLogsAlarm[disambiguator];
      const createdAlarm = this.usageAlarmFactory.addMaxCountAlarm(
        this.incomingLogEventsMetric,
        alarmProps,
        disambiguator,
      );
      this.usageAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    if (props.metricFilter) {
      let metricNamespace: string;
      try {
        metricNamespace = scope
          .createMetricFactory()
          .getNamespaceWithFallback(props.metricFilter.namespace);
      } catch {
        throw new Error(
          "No namespace for the metric filter: set metricFilter.namespace or the namespace in the metric factory defaults",
        );
      }
      const metricName = props.metricFilter.metricName;

      this.matchedLogEventsMetric = metricFactory.metricMatchedLogEvents(
        metricNamespace,
        metricName,
      );
      // the metric filter publishes its metric in the account and region of this stack only
      const { account, region } =
        this.matchedLogEventsMetric.toMetricConfig().metricStat ?? {};
      const stack = Stack.of(scope);
      const differs = (value: string | undefined, stackValue: string) =>
        value !== undefined &&
        Token.compareStrings(value, stackValue) === TokenComparison.DIFFERENT;
      if (differs(account, stack.account) || differs(region, stack.region)) {
        throw new Error(
          "metricFilter cannot be used with a region or account that differs from the stack of the monitoring scope",
        );
      }

      new MetricFilter(scope, `${alarmFriendlyName}-MetricFilter`, {
        logGroup: LogGroup.fromLogGroupName(
          scope,
          `${alarmFriendlyName}-LogGroup`,
          this.logGroupName,
        ),
        filterPattern: props.metricFilter.filterPattern,
        metricNamespace,
        metricName,
        metricValue: "1",
        defaultValue: 0,
      });

      for (const disambiguator in props.addMaxMatchedLogsAlarm) {
        const alarmProps = props.addMaxMatchedLogsAlarm[disambiguator];
        const createdAlarm = this.usageAlarmFactory.addMaxMatchedLogsCountAlarm(
          this.matchedLogEventsMetric,
          alarmProps,
          disambiguator,
        );
        this.matchedLogsAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
    }

    props.useCreatedAlarms?.consume(this.createdAlarms());
  }

  summaryWidgets(): IWidget[] {
    return [
      this.createTitleWidget(),
      ...this.createLogCountWidgets(DefaultSummaryWidgetHeight),
    ];
  }

  widgets(): IWidget[] {
    const filterStatements: string[] = [];

    if (this.pattern) {
      filterStatements.push(`filter @message like /${this.pattern}/`);
    }

    if (this.filterExpressions) {
      for (const expression of this.filterExpressions) {
        if (expression) {
          filterStatements.push(`filter ${expression}`);
        }
      }
    }

    if (filterStatements.length > 0) {
      const height = this.resolveRecommendedHeight(this.limit);

      return [
        this.createTitleWidget(),

        // Log Query Results
        new LogQueryWidget({
          logGroupNames: [this.logGroupName],
          height,
          width: this.matchedLogEventsMetric ? HalfWidth : ThreeQuartersWidth,
          title: this.title ?? `Find ${this.pattern} (limit = ${this.limit})`,
          /**
           * https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax.html
           */
          queryLines: [
            "fields @timestamp, @logStream, @message",
            ...filterStatements,
            "sort @timestamp desc",
            `limit ${this.limit}`,
          ],
        }),

        this.createIncomingLogsWidget(QuarterWidth, height),
        ...(this.matchedLogEventsMetric
          ? [this.createMatchedLogsWidget(QuarterWidth, height)]
          : []),
      ];
    } else {
      return [
        this.createTitleWidget(),
        ...this.createLogCountWidgets(DefaultGraphWidgetHeight),
      ];
    }
  }

  createTitleWidget() {
    return new MonitoringHeaderWidget({
      family: "Log Group",
      title: this.logGroupName,
      goToLinkUrl: this.logGroupUrl,
    });
  }

  createIncomingLogsWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Incoming logs",
      left: [this.incomingLogEventsMetric],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.usageAnnotations,
    });
  }

  createMatchedLogsWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Matched logs",
      left: [this.matchedLogEventsMetric!],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.matchedLogsAnnotations,
    });
  }

  private createLogCountWidgets(height: number): IWidget[] {
    return this.matchedLogEventsMetric
      ? [
          this.createIncomingLogsWidget(HalfWidth, height),
          this.createMatchedLogsWidget(HalfWidth, height),
        ]
      : [this.createIncomingLogsWidget(FullWidth, height)];
  }

  protected resolveRecommendedHeight(numRows: number) {
    const heightPerLine = 1;
    const recommendedHeight = heightPerLine * numRows;
    return Math.max(recommendedHeight, DefaultLogWidgetHeight);
  }
}
