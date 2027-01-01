import { Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import {
  ComparisonOperator,
  TreatMissingData,
} from "aws-cdk-lib/aws-cloudwatch";
import { FilterPattern } from "aws-cdk-lib/aws-logs";

import { LogMonitoring, MonitoringFacade } from "../../../lib";
import { addMonitoringDashboardsToStack } from "../../utils/SnapshotUtil";
import { TestMonitoringScope } from "../TestMonitoringScope";

test("snapshot test", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    pattern: "DummyPattern",
    title: "DummyTitle",
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: custom limit", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    pattern: "DummyPattern",
    limit: 500,
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: no pattern", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: filterExpressions", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    filterExpressions: [`level = "ERROR"`, "sampling_rate = 0"],
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: pattern and filterExpressions", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    pattern: "DummyPattern",
    filterExpressions: [`level = "ERROR"`],
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: with alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  let numAlarmsCreated = 0;

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    pattern: "DummyPattern",
    addMinIncomingLogsAlarm: {
      Warning: {
        minCount: 20,
        treatMissingDataOverride: TreatMissingData.BREACHING,
      },
    },
    addMaxIncomingLogsAlarm: {
      Critical: {
        maxCount: 9001,
      },
    },
    useCreatedAlarms: {
      consume(alarms) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(2);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: metric filter with alarm", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  let numAlarmsCreated = 0;

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    pattern: "ERROR",
    metricFilter: {
      filterPattern: FilterPattern.literal("ERROR"),
      metricName: "ErrorCount",
    },
    addMaxMatchedLogsAlarm: {
      Critical: {
        maxCount: 5,
      },
    },
    useCreatedAlarms: {
      consume(alarms) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(1);

  const template = Template.fromStack(stack);
  template.hasResourceProperties("AWS::Logs::MetricFilter", {
    LogGroupName: "DummyLogGroup",
    FilterPattern: "ERROR",
    MetricTransformations: [
      {
        MetricName: "ErrorCount",
        MetricNamespace: "DummyNamespace",
        MetricValue: "1",
        DefaultValue: 0,
      },
    ],
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName: "Test-DummyLogGroup-Max-Matched-Logs-Count-Critical",
    Metrics: [
      {
        MetricStat: {
          Metric: {
            Namespace: "DummyNamespace",
            MetricName: "ErrorCount",
          },
          Stat: "Sum",
        },
      },
    ],
    Threshold: 5,
    ComparisonOperator: "GreaterThanThreshold",
    TreatMissingData: "notBreaching",
  });
  expect(template).toMatchSnapshot();
});

test("snapshot test: metric filter with custom namespace and metric name", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const monitoring = new LogMonitoring(scope, {
    logGroupName: "DummyLogGroup",
    metricFilter: {
      filterPattern: FilterPattern.stringValue("$.level", "=", "ERROR"),
      namespace: "MyNamespace",
      metricName: "ErrorCount",
    },
    addMaxMatchedLogsAlarm: {
      Critical: {
        maxCount: 5,
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);

  const template = Template.fromStack(stack);
  template.hasResourceProperties("AWS::Logs::MetricFilter", {
    FilterPattern: '{ $.level = "ERROR" }',
    MetricTransformations: [
      {
        MetricName: "ErrorCount",
        MetricNamespace: "MyNamespace",
      },
    ],
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    Metrics: [
      {
        MetricStat: {
          Metric: {
            Namespace: "MyNamespace",
            MetricName: "ErrorCount",
          },
        },
      },
    ],
  });
  expect(template).toMatchSnapshot();
});

test("metric filter without alarm, through the facade", () => {
  const stack = new Stack();

  const facade = new MonitoringFacade(stack, "Monitoring", {
    metricFactoryDefaults: { namespace: "FacadeNamespace" },
  });

  facade.monitorLog({
    logGroupName: "/aws/lambda/my-function",
    alarmFriendlyName: "MyFunctionErrors",
    metricFilter: {
      filterPattern: FilterPattern.anyTerm("ERROR", "FATAL"),
      metricName: "MyFunctionErrorCount",
    },
  });

  const template = Template.fromStack(stack);
  template.resourceCountIs("AWS::Logs::MetricFilter", 1);
  template.hasResourceProperties("AWS::Logs::MetricFilter", {
    LogGroupName: "/aws/lambda/my-function",
    FilterPattern: '?"ERROR" ?"FATAL"',
    MetricTransformations: [
      {
        MetricName: "MyFunctionErrorCount",
        MetricNamespace: "FacadeNamespace",
        MetricValue: "1",
        DefaultValue: 0,
      },
    ],
  });
  template.resourceCountIs("AWS::CloudWatch::Alarm", 0);
});

test("throws when addMaxMatchedLogsAlarm is set without metricFilter", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  expect(
    () =>
      new LogMonitoring(scope, {
        logGroupName: "DummyLogGroup",
        pattern: "ERROR",
        addMaxMatchedLogsAlarm: {
          Critical: {
            maxCount: 5,
          },
        },
      }),
  ).toThrow("metricFilter must be set when addMaxMatchedLogsAlarm is set");
});

test("throws when metricFilter has no namespace and the facade has no default namespace", () => {
  const stack = new Stack();

  const facade = new MonitoringFacade(stack, "Monitoring");

  expect(() =>
    facade.monitorLog({
      logGroupName: "DummyLogGroup",
      metricFilter: {
        filterPattern: FilterPattern.literal("ERROR"),
        metricName: "ErrorCount",
      },
    }),
  ).toThrow(
    "No namespace for the metric filter: set metricFilter.namespace or the namespace in the metric factory defaults",
  );
});

test("throws when metricFilter is used with a region or account that differs from the stack", () => {
  const stack = new Stack(undefined, "Stack", {
    env: { account: "111111111111", region: "us-east-1" },
  });

  const scope = new TestMonitoringScope(stack, "Scope");

  for (const location of [
    { region: "eu-west-1" },
    { account: "222222222222" },
  ]) {
    expect(
      () =>
        new LogMonitoring(scope, {
          logGroupName: "DummyLogGroup",
          ...location,
          metricFilter: {
            filterPattern: FilterPattern.literal("ERROR"),
            metricName: "ErrorCount",
          },
        }),
    ).toThrow(
      "metricFilter cannot be used with a region or account that differs from the stack of the monitoring scope",
    );
  }
});

test("metric filter through the facade with two alarms and overrides", () => {
  const stack = new Stack();

  const facade = new MonitoringFacade(stack, "Monitoring", {
    metricFactoryDefaults: {
      namespace: "FacadeNamespace",
    },
  });

  facade.monitorLog({
    logGroupName: "DummyLogGroup",
    metricFilter: {
      filterPattern: FilterPattern.literal("ERROR"),
      metricName: "ErrorCount",
    },
    addMaxMatchedLogsAlarm: {
      Warning: {
        maxCount: 1,
      },
      Critical: {
        maxCount: 5,
        comparisonOperatorOverride:
          ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingDataOverride: TreatMissingData.BREACHING,
      },
    },
  });

  const template = Template.fromStack(stack);
  template.resourceCountIs("AWS::Logs::MetricFilter", 1);
  template.resourceCountIs("AWS::CloudWatch::Alarm", 2);
  template.hasResourceProperties("AWS::Logs::MetricFilter", {
    MetricTransformations: [
      {
        MetricName: "ErrorCount",
        MetricNamespace: "FacadeNamespace",
      },
    ],
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName: Match.stringLikeRegexp("Max-Matched-Logs-Count-Warning$"),
    Threshold: 1,
    ComparisonOperator: "GreaterThanThreshold",
    TreatMissingData: "notBreaching",
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName: Match.stringLikeRegexp("Max-Matched-Logs-Count-Critical$"),
    Threshold: 5,
    ComparisonOperator: "GreaterThanOrEqualToThreshold",
    TreatMissingData: "breaching",
  });
});
