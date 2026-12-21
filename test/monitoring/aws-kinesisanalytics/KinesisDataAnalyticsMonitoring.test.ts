import { Duration, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";

import { KinesisDataAnalyticsMonitoring } from "../../../lib";
import { addMonitoringDashboardsToStack } from "../../utils/SnapshotUtil";
import { TestMonitoringScope } from "../TestMonitoringScope";

test("snapshot test: no alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new KinesisDataAnalyticsMonitoring(scope, {
    application: "DummyApplication",
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  let numAlarmsCreated = 0;

  const monitoring = new KinesisDataAnalyticsMonitoring(scope, {
    application: "DummyApplication",
    addDowntimeAlarm: {
      Warning: {
        maxDowntimeInMillis: 300_000,
      },
    },
    addFullRestartCountAlarm: {
      Warning: {
        maxFullRestartCount: 1,
      },
    },
    addFullRestartRateAlarm: {
      Warning: {
        maxErrorRate: 0.1,
      },
    },
    addCheckpointFailureCountAlarm: {
      Warning: {
        maxErrorCount: 5,
      },
    },
    addCheckpointFailureRateAlarm: {
      Warning: {
        maxErrorRate: 0.1,
      },
    },
    addBackPressuredTimeMsPerSecondAlarm: {
      Warning: {
        maxBackPressuredTimeMsPerSecond: 500,
      },
    },
    addMillisBehindLatestAlarm: {
      Warning: {
        maxAgeInMillis: 60_000,
      },
    },
    useCreatedAlarms: {
      consume(alarms) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(7);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("millisBehindLatest alarm is a Metrics Insights query over all sources of the application", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  new KinesisDataAnalyticsMonitoring(scope, {
    application: "my-flink-app",
    addMillisBehindLatestAlarm: {
      Critical: {
        maxAgeInMillis: 60_000,
      },
    },
  });

  const template = Template.fromStack(stack);
  template.resourceCountIs("AWS::CloudWatch::Alarm", 1);
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    Metrics: [
      {
        Expression:
          "SELECT MAX(millisBehindLatest) FROM SCHEMA(\"AWS/KinesisAnalytics\", Application, Flow, Id) WHERE Application = 'my-flink-app'",
        Period: 300,
        ReturnData: true,
      },
    ],
    Threshold: 60_000,
    ComparisonOperator: "GreaterThanThreshold",
    TreatMissingData: "missing",
  });
});

test("millisBehindLatest alarm is limited to the configured account", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  new KinesisDataAnalyticsMonitoring(scope, {
    application: "my-flink-app",
    account: "111111111111",
    addMillisBehindLatestAlarm: {
      Critical: {
        maxAgeInMillis: 60_000,
        period: Duration.minutes(1),
      },
    },
  });

  Template.fromStack(stack).hasResourceProperties("AWS::CloudWatch::Alarm", {
    Metrics: [
      {
        Expression:
          "SELECT MAX(millisBehindLatest) FROM SCHEMA(\"AWS/KinesisAnalytics\", Application, Flow, Id) WHERE Application = 'my-flink-app' AND AWS.AccountId = '111111111111'",
        Period: 60,
      },
    ],
  });
});

test("millisBehindLatest widget searches every source Id of the application", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new KinesisDataAnalyticsMonitoring(scope, {
    application: "my-flink-app",
  });

  const config = monitoring.millisBehindLatestPerSourceMetric.toMetricConfig();
  expect(config.mathExpression?.expression).toStrictEqual(
    `SEARCH('{"AWS/KinesisAnalytics","Application","Flow","Id"} "Application"="my-flink-app" MetricName="millisBehindLatest"', 'Maximum', 300)`,
  );
  expect(config.renderingProperties?.label).toStrictEqual("${PROP('Dim.Id')}");
});

test("millisBehindLatest alarm rejects sample count options", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  expect(
    () =>
      new KinesisDataAnalyticsMonitoring(scope, {
        application: "my-flink-app",
        addMillisBehindLatestAlarm: {
          Critical: {
            maxAgeInMillis: 60_000,
            minSampleCountToEvaluateDatapoint: 3,
          },
        },
      }),
  ).toThrow(/not supported for the millisBehindLatest alarm/);
});

test("millisBehindLatest alarm is not limited to an account when the metrics are in the stack's account", () => {
  const stack = new Stack(undefined, "Stack", {
    env: { account: "111111111111", region: "us-east-1" },
  });

  const scope = new TestMonitoringScope(stack, "Scope");

  new KinesisDataAnalyticsMonitoring(scope, {
    application: "my-flink-app",
    account: "111111111111",
    region: "us-east-1",
    addMillisBehindLatestAlarm: {
      Critical: {
        maxAgeInMillis: 60_000,
      },
    },
  });

  Template.fromStack(stack).hasResourceProperties("AWS::CloudWatch::Alarm", {
    Metrics: [
      {
        Expression:
          "SELECT MAX(millisBehindLatest) FROM SCHEMA(\"AWS/KinesisAnalytics\", Application, Flow, Id) WHERE Application = 'my-flink-app'",
      },
    ],
  });
});

test("millisBehindLatest alarm rejects metrics in another region", () => {
  const stack = new Stack(undefined, "Stack", {
    env: { account: "111111111111", region: "us-east-1" },
  });

  const scope = new TestMonitoringScope(stack, "Scope");

  expect(
    () =>
      new KinesisDataAnalyticsMonitoring(scope, {
        application: "my-flink-app",
        region: "eu-west-1",
        addMillisBehindLatestAlarm: {
          Critical: {
            maxAgeInMillis: 60_000,
          },
        },
      }),
  ).toThrow(/requires the metrics to be in the stack's Region/);
});

test("millisBehindLatest widget works for metrics in another region without an alarm", () => {
  const stack = new Stack(undefined, "Stack", {
    env: { account: "111111111111", region: "us-east-1" },
  });

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new KinesisDataAnalyticsMonitoring(scope, {
    application: "my-flink-app",
    region: "eu-west-1",
  });

  expect(
    monitoring.millisBehindLatestPerSourceMetric.toMetricConfig().mathExpression
      ?.searchRegion,
  ).toStrictEqual("eu-west-1");
});
